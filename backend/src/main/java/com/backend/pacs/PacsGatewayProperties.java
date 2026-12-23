package com.backend.pacs;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Aracı modülün adresleri. Aynı servise backend, tarayıcı ve AI modülü farklı ağlardan ulaşır.
 */
@ConfigurationProperties("pacs.gateway")
public record PacsGatewayProperties(String baseUrl, String publicUrl, String aiUrl, String serviceKey) {
}
