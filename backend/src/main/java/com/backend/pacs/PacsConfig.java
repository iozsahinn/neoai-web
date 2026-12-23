package com.backend.pacs;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

import java.time.Duration;

@Configuration
@EnableConfigurationProperties(PacsGatewayProperties.class)
public class PacsConfig {

    @Bean
    public PacsGatewayClient pacsGatewayClient(RestClient.Builder builder, PacsGatewayProperties properties) {
        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout(Duration.ofSeconds(3));
        requestFactory.setReadTimeout(Duration.ofSeconds(60)); // ilk açılışta videolar PACS'tan kopyalanır
        return new PacsGatewayClient(builder.requestFactory(requestFactory), properties);
    }
}
