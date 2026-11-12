package com.yieldengine.mongo.config;

import com.mongodb.ConnectionString;
import com.mongodb.MongoClientSettings;
import com.mongodb.client.MongoClient;
import com.mongodb.client.MongoClients;
import org.bson.UuidRepresentation;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.mongodb.MongoDatabaseFactory;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.SimpleMongoClientDatabaseFactory;
import org.springframework.data.mongodb.core.convert.DefaultMongoTypeMapper;
import org.springframework.data.mongodb.core.convert.MappingMongoConverter;
import org.springframework.data.mongodb.core.convert.MongoCustomConversions;
import org.springframework.data.mongodb.core.convert.NoOpDbRefResolver;
import org.springframework.data.mongodb.core.mapping.MongoMappingContext;
import org.springframework.data.mongodb.repository.config.EnableMongoRepositories;

import java.util.Collections;
import java.util.concurrent.TimeUnit;

/**
 * Configures Spring Data MongoDB (Atlas M0 Singapore or container test URI) only when
 * {@code app.mongodb.enabled=true}, leaving PostgreSQL-only environments and tests unaffected.
 */
@Configuration
@ConditionalOnProperty(name = "app.mongodb.enabled", havingValue = "true")
@EnableMongoRepositories(basePackages = "com.yieldengine.mongo.repository")
public class MongoStoreConfig {

    @Bean
    public ConnectionString mongoConnectionString(@Value("${spring.data.mongodb.uri:}") String mongoUri) {
        if (mongoUri == null || mongoUri.isBlank()) {
            throw new IllegalStateException(
                    "SPRING_DATA_MONGODB_URI must be set when APP_MONGODB_ENABLED=true"
            );
        }
        return new ConnectionString(mongoUri.trim());
    }

    @Bean(destroyMethod = "close")
    public MongoClient mongoClient(ConnectionString mongoConnectionString) {
        MongoClientSettings settings = MongoClientSettings.builder()
                .applyConnectionString(mongoConnectionString)
                .uuidRepresentation(UuidRepresentation.STANDARD)
                .applyToSocketSettings(s -> s
                        .connectTimeout(5, TimeUnit.SECONDS)
                        .readTimeout(8, TimeUnit.SECONDS))
                .applyToClusterSettings(c -> c
                        .serverSelectionTimeout(6, TimeUnit.SECONDS))
                .build();
        return MongoClients.create(settings);
    }

    @Bean
    public MongoDatabaseFactory mongoDatabaseFactory(
            MongoClient mongoClient,
            ConnectionString mongoConnectionString,
            @Value("${spring.data.mongodb.database:arenapulse}") String defaultDatabase
    ) {
        String dbName = mongoConnectionString.getDatabase();
        if (dbName == null || dbName.isBlank()) {
            dbName = (defaultDatabase != null && !defaultDatabase.isBlank())
                    ? defaultDatabase.trim()
                    : "arenapulse";
        }
        return new SimpleMongoClientDatabaseFactory(mongoClient, dbName);
    }

    @Bean
    public MongoCustomConversions mongoCustomConversions() {
        return new MongoCustomConversions(Collections.emptyList());
    }

    @Bean
    public MongoMappingContext mongoMappingContext(MongoCustomConversions conversions) {
        MongoMappingContext context = new MongoMappingContext();
        context.setSimpleTypeHolder(conversions.getSimpleTypeHolder());
        context.setAutoIndexCreation(true);
        return context;
    }

    @Bean
    public MappingMongoConverter mappingMongoConverter(
            MongoDatabaseFactory factory,
            MongoMappingContext context,
            MongoCustomConversions conversions
    ) {
        MappingMongoConverter converter = new MappingMongoConverter(NoOpDbRefResolver.INSTANCE, context);
        converter.setCustomConversions(conversions);
        converter.setTypeMapper(new DefaultMongoTypeMapper(null));
        converter.setMapKeyDotReplacement("_");
        converter.afterPropertiesSet();
        return converter;
    }

    @Bean
    public MongoTemplate mongoTemplate(MongoDatabaseFactory factory, MappingMongoConverter converter) {
        return new MongoTemplate(factory, converter);
    }
}

