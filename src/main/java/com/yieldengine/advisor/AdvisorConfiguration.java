package com.yieldengine.advisor;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Configuration;

@Configuration
@EnableConfigurationProperties(AdvisorProperties.class)
public class AdvisorConfiguration {}
