import { createHmac } from 'node:crypto';
import { createServer } from 'node:http';

const port = Number(process.env.MOMO_FIXTURE_PORT ?? 18122);
const partnerCode = process.env.MOMO_PARTNER_CODE || 'ARENAPULSE_MOMO_SANDBOX';
const accessKey = process.env.MOMO_ACCESS_KEY || 'fixture-momo-access-key';
const secretKey = process.env.MOMO_SECRET_KEY || 'fixture-momo-secret-key-local-only';
const orders = new Map();

function hmacSha256Hex(raw, key) {
  return createHmac('sha256', key).update(raw, 'utf8').digest('hex');
}

function buildCreateRawSignature(body) {
  return (
    `accessKey=${accessKey}` +
    `&amount=${body.amount}` +
    `&extraData=${body.extraData ?? ''}` +
    `&ipnUrl=${body.ipnUrl ?? ''}` +
    `&orderId=${body.orderId}` +
    `&orderInfo=${body.orderInfo ?? ''}` +
    `&partnerCode=${body.partnerCode}` +
    `&redirectUrl=${body.redirectUrl ?? ''}` +
    `&requestId=${body.requestId}` +
    `&requestType=${body.requestType ?? 'captureWallet'}`
  );
}

function buildIpnRawSignature(payload) {
  return (
    `accessKey=${accessKey}` +
    `&amount=${payload.amount}` +
    `&extraData=${payload.extraData}` +
    `&message=${payload.message}` +
    `&orderId=${payload.orderId}` +
    `&orderInfo=${payload.orderInfo}` +
    `&orderType=${payload.orderType}` +
    `&partnerCode=${payload.partnerCode}` +
    `&payType=${payload.payType}` +
    `&requestId=${payload.requestId}` +
    `&responseTime=${payload.responseTime}` +
    `&resultCode=${payload.resultCode}` +
    `&transId=${payload.transId}`
  );
}

async function readJson(request) {
  let raw = '';
  for await (const chunk of request) {
    raw += chunk;
    if (raw.length > 16_384) throw new Error('Payload quá lớn.');
  }
  return JSON.parse(raw);
}

createServer(async (request, response) => {
  const send = (status, body) => {
    response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    response.end(JSON.stringify(body));
  };

  if (request.method === 'GET' && request.url === '/health') {
    return send(200, { status: 'UP', partnerCode, ordersCount: orders.size });
  }
  if (request.method !== 'POST') {
    return send(405, { error: 'Chỉ hỗ trợ POST (trừ /health).' });
  }

  try {
    if (request.url === '/v2/gateway/api/create') {
      const body = await readJson(request);
      const expectedSig = hmacSha256Hex(buildCreateRawSignature(body), secretKey);
      if (body.partnerCode !== partnerCode || body.signature !== expectedSig) {
        return send(400, {
          partnerCode: body.partnerCode ?? '',
          orderId: body.orderId ?? '',
          requestId: body.requestId ?? '',
          amount: body.amount ?? 0,
          resultCode: 10,
          message: 'Sai partnerCode hoặc chữ ký HMAC-SHA256 tạo phiên MoMo.',
        });
      }
      if (!Number.isFinite(body.amount) || body.amount < 1000 || body.amount > 50_000_000) {
        return send(400, {
          partnerCode,
          orderId: body.orderId,
          requestId: body.requestId,
          amount: body.amount,
          resultCode: 20,
          message: 'Số tiền không hợp lệ.',
        });
      }

      const order = {
        partnerCode,
        orderId: body.orderId,
        requestId: body.requestId,
        amount: body.amount,
        orderInfo: body.orderInfo ?? '',
        extraData: body.extraData ?? '',
        ipnUrl: body.ipnUrl,
        redirectUrl: body.redirectUrl,
        createdAt: Date.now(),
      };
      orders.set(body.orderId, order);

      return send(200, {
        partnerCode,
        orderId: body.orderId,
        requestId: body.requestId,
        amount: body.amount,
        responseTime: Date.now(),
        resultCode: 0,
        message: 'Thành công.',
        payUrl: `http://127.0.0.1:${port}/pay?orderId=${encodeURIComponent(body.orderId)}`,
        qrCodeUrl: `00020101021226180010vn.momo.qr0108${body.orderId}`,
        deeplink: `momo://app?action=payWithApp&orderId=${encodeURIComponent(body.orderId)}`,
        signature: expectedSig,
      });
    }

    if (request.url === '/simulate') {
      const body = await readJson(request);
      const order = orders.get(body.orderId);
      if (!order) {
        return send(404, { error: 'Không tìm thấy orderId MoMo đã khởi tạo trên checkout.' });
      }
      const scenario = body.case ?? 'success';
      if (!['success', 'failed', 'bad-signature'].includes(scenario)) {
        return send(400, { error: 'case phải là success | failed | bad-signature.' });
      }
      const resultCode = scenario === 'failed' ? 1006 : 0;
      const ipnPayload = {
        partnerCode: order.partnerCode,
        orderId: order.orderId,
        requestId: order.requestId,
        amount: order.amount,
        orderInfo: order.orderInfo,
        orderType: 'momo_wallet',
        transId: Number(body.transId ?? Math.floor(1_000_000_000 + Math.random() * 8_000_000_000)),
        resultCode,
        message: resultCode === 0 ? 'Successful.' : 'Giao dịch bị người dùng từ chối.',
        payType: 'qr',
        responseTime: Date.now(),
        extraData: order.extraData,
        signature: '',
      };
      const validSig = hmacSha256Hex(buildIpnRawSignature(ipnPayload), secretKey);
      ipnPayload.signature = scenario === 'bad-signature' ? `${validSig.slice(0, -4)}0000` : validSig;

      const callback = await fetch(order.ipnUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(ipnPayload),
      });
      const text = await callback.text();
      return send(callback.ok ? 200 : callback.status, {
        deliveredTo: order.ipnUrl,
        backendStatus: callback.status,
        orderId: order.orderId,
        resultCode,
        body: text || null,
      });
    }

    return send(404, { error: 'Đường dẫn MoMo fixture không hợp lệ.' });
  } catch (error) {
    return send(400, { error: error instanceof Error ? error.message : 'Lỗi MoMo fixture.' });
  }
}).listen(port, '127.0.0.1', () => {
  console.log(`MoMo PayGate v2 local fixture listening on http://127.0.0.1:${port}`);
});

