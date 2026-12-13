# ArenaPulse court advisor sidecar

This optional service provides Spring AI court advice to the existing ArenaPulse backend. It is isolated because Spring AI 1.1 supports Spring Boot 3.4/3.5 while the main application uses Boot 3.3.5. The main `pom.xml`, booking and payment transactions remain independent. This project uses Java 17, Boot 3.5.16 and Spring AI 1.1.8.

The internal endpoint is `POST http://127.0.0.1:8091/internal/advise`. The backend authenticates with `Authorization: Bearer <ADVISOR_INTERNAL_TOKEN>`; this token and the provider key must never reach the browser. The service binds to loopback by default, does not allow CORS, and exposes no operational/configuration endpoints. Configure network isolation separately if deployed as a container on another host.

The request is `{message, language, history, catalogue}`. Message/history content is limited to 2,000 characters, history to 12 user/assistant turns, and the public catalogue to 100 courts. The service receives no user ID, session token, profile or venue chat transcript. It does not persist conversation history. The response is `{answer, followUpQuestions, recommendedGroupIds}` with a 2,000-character answer, at most three follow-up questions and four court IDs. The main server supplies authoritative cards for these IDs.

## Configure and run

Supply environment variables through a protected service environment or secret manager. The application does not load the repository `.env`.

| Variable | Meaning | Default |
| --- | --- | --- |
| `ADVISOR_ENABLED` | Explicitly enable model advice | `false` |
| `OPENAI_API_KEY` | Provider API key, server-side only | empty |
| `ADVISOR_MODEL` | Operator-selected compatible model | empty |
| `ADVISOR_INTERNAL_TOKEN` | Shared server-to-server secret | empty |
| `ADVISOR_OPENAI_BASE_URL` | Trusted HTTPS provider root, optionally ending in `/v1` | `https://api.openai.com` |
| `ADVISOR_WIRE_API` | `chat-completions` or `responses` | `chat-completions` |
| `ADVISOR_REASONING_EFFORT` | Responses only. Default omits the setting. Other values depend on the provider and model. | `default` |
| `ADVISOR_PORT` | Internal listener port | `8091` |

When disabled or missing the key/model/token, the application starts without an AI client and responds with safe HTTP 503. A configured token is required before any request body is processed; an incorrect token returns 401. HTTP errors never echo provider exceptions, prompts, credentials or request content. Do not enable request/response or AI prompt logging in production.

```bash
mvn -f advisor-ai/pom.xml test
mvn -f advisor-ai/pom.xml package
java -jar advisor-ai/target/arena-advisor-ai-1.0.0-SNAPSHOT.jar
```

Activation is an operational step; this source change does not configure credentials, spend provider credits or deploy the service. The main application must enable its own gateway and configure the matching internal token/URL separately.

## Bounded model and tool flow

Each request makes at most two Spring AI `ChatClient.call().entity(...)` calls:

1. Extract stated sport/area/player-count/budget constraints into `SearchCriteria`; unspecified constraints stay null.
2. Invoke exactly one request-scoped `@Tool searchCourts(...)` through Spring AI `ToolCallbacks`. The immutable tool searches only the supplied public catalogue, using accent/case folding, exact supported player counts and advertised minimum VND per listed slot. It returns at most four courts.
3. Generate structured `Advice` using only those matches. A server-side check removes IDs absent from the tool result, deduplicates IDs and caps all response fields.

Automatic model-driven tool recursion is disabled on both requests. The provider has a 3-second connection timeout, 10-second read timeout per call, no automatic retry, 180 criteria output tokens and 700 final output tokens. The sidecar accepts at most two concurrent model flows; the main gateway applies per-user rate limiting and an overall 25-second request timeout. No database, HTTP, booking, payment or profile tool is exposed.

User text, prior turns and catalogue strings are marked untrusted data in a fixed server system prompt. Previous turns are placed in a bounded data message, never accepted as a system message. Output is plain text and server-issued cards; structured output constrains shape, not factual accuracy. Availability is never inferred from a listing, prices are advertised ranges rather than a locked quote, and METERED units must be checked in court details. Missing/unknown player-count metadata does not satisfy an explicit player-count filter. The bounded catalogue can omit other matching courts; the assistant must not claim an exhaustive global search.

The standard test suite uses fixtures with the Spring AI `ChatClient`, structured converter and tool callback. It does not contact an external model. Responses requests use `/v1/responses`, set `store` and `stream` to false and reject incomplete answers, refusals and tool calls. The advisor supplies the court catalogue itself. Reasoning tokens can consume the output budget, so check both calls with the intended model and effort.

## Opt-in provider check

Configure the provider key through the test process environment and explicitly set `ADVISOR_OPENAI_BASE_URL` and `ADVISOR_MODEL`. For the Responses API, set `ADVISOR_WIRE_API=responses`. Run `mvn -f advisor-ai/pom.xml -Dtest=AdvisorLiveCheck test`. This check enables only the test context, uses a generated internal token and makes up to two potentially billable calls with synthetic data. It expects one affordable football court in Thủ Đức for ten people. No web server or production catalogue is involved.

Access to the model list alone does not prove permission to generate a response. HTTP 403 with `client_not_allowed` requires a provider plan or endpoint that allows direct server SDK calls from a chat application. Leave the production gateway disabled until the live check succeeds.

Official references: [Spring AI 1.1 getting started](https://docs.spring.io/spring-ai/reference/1.1/getting-started.html), [ChatClient](https://docs.spring.io/spring-ai/reference/1.1/api/chatclient.html), [tools](https://docs.spring.io/spring-ai/reference/1.1/api/tools.html), [OpenAI adapter](https://docs.spring.io/spring-ai/reference/1.1/api/chat/openai-chat.html), [structured output](https://docs.spring.io/spring-ai/reference/1.1/api/structured-output-converter.html).
