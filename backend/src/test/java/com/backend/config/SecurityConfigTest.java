package com.backend.config;

import com.backend.ai.analysis.controller.AiAnalysisController;
import com.backend.ai.analysis.service.AiAnalysisService;
import com.backend.ai.analysis.service.AiModuleIntegrationService;
import com.backend.auth.ApplicationConfig;
import com.backend.auth.AuthController;
import com.backend.auth.JwtAuthenticationFilter;
import com.backend.auth.JwtService;
import com.backend.auth.SecurityService;
import com.backend.cloud.controller.GCSStorageController;
import com.backend.cloud.service.GCSStorageService;
import com.backend.datamanagment.controller.ExaminationVideoListingController;
import com.backend.datamanagment.service.ExaminationVideoListingService;
import com.backend.model.entity.HealthDataType;
import com.backend.model.entity.Role;
import com.backend.model.entity.User;
import com.backend.model.repository.UserRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.util.EnumSet;
import java.util.Optional;
import java.util.stream.Stream;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Kimin hangi uca ulaşabildiğini gerçek güvenlik zinciri ve gerçek JWT ile sınar.
 * Veritabanı ve bulut servisleri sahtedir; PostgreSQL ve gcp-key.json gerekmez.
 */
@WebMvcTest(controllers = {
        AuthController.class,
        ExaminationVideoListingController.class,
        GCSStorageController.class,
        AiAnalysisController.class
})
@Import({SecurityConfig.class, ApplicationConfig.class, JwtAuthenticationFilter.class,
        JwtService.class, SecurityService.class})
class SecurityConfigTest {

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private JwtService jwtService;
    @Autowired
    private PasswordEncoder passwordEncoder;

    @MockitoBean
    private UserRepository userRepository;
    @MockitoBean(name = "GCSStorageService")
    private GCSStorageService storageService;
    @MockitoBean
    private ExaminationVideoListingService videoListingService;
    @MockitoBean
    private AiAnalysisService aiAnalysisService;
    @MockitoBean
    private AiModuleIntegrationService aiModuleIntegrationService;

    /** Hasta verisi döndüren veya yazan bütün uçlar. */
    static Stream<Endpoint> patientDataEndpoints() {
        return Stream.of(
                new Endpoint(HttpMethod.GET, "/api/v1/examinations?patientId=1001", ""),
                new Endpoint(HttpMethod.GET, "/api/v1/examinations/1001", ""),
                new Endpoint(HttpMethod.GET, "/api/v1/examinations/1001/1713264463_EX_133", ""),
                new Endpoint(HttpMethod.POST, "/api/v1/examinations/1001/EX_133/upload-urls", "[\"R1\"]"),
                new Endpoint(HttpMethod.GET, "/api/v1/assets/list?folder=PT_1001", ""),
                new Endpoint(HttpMethod.POST, "/api/v1/ai-analysis",
                        "{\"examinationId\": \"EX_133\", \"patientId\": 1001}"),
                new Endpoint(HttpMethod.GET, "/api/v1/ai-analysis/3f2b8c1e-0000-4000-8000-000000000001", "")
        );
    }

    @ParameterizedTest
    @MethodSource("patientDataEndpoints")
    void userWithoutUltrasoundAccessIsForbidden(Endpoint endpoint) throws Exception {
        User user = existingUser(Role.DOCTOR, EnumSet.of(HealthDataType.MRI));

        mockMvc.perform(endpoint.asUser(tokenOf(user))).andExpect(status().isForbidden());

        verifyNoInteractions(storageService, videoListingService, aiAnalysisService, aiModuleIntegrationService);
    }

    @ParameterizedTest
    @MethodSource("patientDataEndpoints")
    void userWithUltrasoundAccessIsAllowed(Endpoint endpoint) throws Exception {
        User user = existingUser(Role.DOCTOR, EnumSet.of(HealthDataType.ULTRASOUND));

        mockMvc.perform(endpoint.asUser(tokenOf(user))).andExpect(status().is2xxSuccessful());
    }

    @ParameterizedTest
    @MethodSource("patientDataEndpoints")
    void requestWithoutTokenIsForbidden(Endpoint endpoint) throws Exception {
        mockMvc.perform(endpoint.anonymous()).andExpect(status().isForbidden());
    }

    @Test
    void adminRoleDoesNotBypassDataTypeCheck() throws Exception {
        User admin = existingUser(Role.ADMIN, EnumSet.of(HealthDataType.CT));

        mockMvc.perform(get("/api/v1/examinations/1001").header("Authorization", "Bearer " + tokenOf(admin)))
                .andExpect(status().isForbidden());
    }

    @Test
    void tokenStopsWorkingWhenAccountIsDisabled() throws Exception {
        User user = existingUser(Role.DOCTOR, EnumSet.of(HealthDataType.ULTRASOUND));
        String token = tokenOf(user);
        user.setEnabled(false);

        mockMvc.perform(get("/api/v1/examinations/1001").header("Authorization", "Bearer " + token))
                .andExpect(status().isForbidden());
    }

    @Test
    void publicRegistrationIsClosed() throws Exception {
        mockMvc.perform(post("/api/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"username": "yeni", "password": "Sifre1234",
                                 "email": "yeni@example.com", "role": "ADMIN"}
                                """))
                .andExpect(status().isForbidden());

        verify(userRepository, never()).save(any());
    }

    @Test
    void loginStaysPublic() throws Exception {
        User user = existingUser(Role.DOCTOR, EnumSet.of(HealthDataType.ULTRASOUND));
        user.setHashedSaltedPassword(passwordEncoder.encode("Sifre1234"));

        mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\": \"doktor\", \"password\": \"Sifre1234\"}"))
                .andExpect(status().isOk());
    }

    private User existingUser(Role role, EnumSet<HealthDataType> dataTypes) {
        User user = new User();
        user.setUserName("doktor");
        user.setRole(role);
        user.setAllowedDataTypes(dataTypes);
        when(userRepository.findByUserName("doktor")).thenReturn(Optional.of(user));
        return user;
    }

    private String tokenOf(User user) {
        return jwtService.generateToken(user);
    }

    record Endpoint(HttpMethod method, String url, String body) {
        MockHttpServletRequestBuilder anonymous() {
            return request(method, url).contentType(MediaType.APPLICATION_JSON).content(body);
        }

        MockHttpServletRequestBuilder asUser(String token) {
            return anonymous().header("Authorization", "Bearer " + token);
        }
    }
}
