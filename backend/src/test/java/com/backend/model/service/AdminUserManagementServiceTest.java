package com.backend.model.service;

import com.backend.model.dto.AdminUserCreateRequest;
import com.backend.model.dto.UserDTO;
import com.backend.model.entity.HealthDataType;
import com.backend.model.entity.Role;
import com.backend.model.entity.User;
import com.backend.model.repository.UserRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Rol ve veri türü vermenin tek yolunun admin'in kullanıcı yönetimi olduğunu sınar. */
@ExtendWith(MockitoExtension.class)
class AdminUserManagementServiceTest {

    @Mock
    private UserRepository userRepository;
    @Mock
    private PasswordEncoder passwordEncoder;
    @InjectMocks
    private AdminUserManagementService service;

    @Test
    void adminCanAssignRoleAndDataTypes() {
        when(userRepository.save(any())).thenAnswer(invocation -> invocation.getArgument(0));

        UserDTO created = service.createUser(userWithRole(Role.ADMIN), newAdminRequest());

        assertThat(created.getRole()).isEqualTo(Role.ADMIN);
        assertThat(created.getAllowedDataTypes())
                .containsExactlyInAnyOrder(HealthDataType.MRI, HealthDataType.CT);
    }

    @Test
    void doctorCannotCreateUsers() {
        assertThatThrownBy(() -> service.createUser(userWithRole(Role.DOCTOR), newAdminRequest()))
                .isInstanceOf(AccessDeniedException.class);

        verify(userRepository, never()).save(any());
    }

    private User userWithRole(Role role) {
        User user = new User();
        user.setRole(role);
        return user;
    }

    private AdminUserCreateRequest newAdminRequest() {
        AdminUserCreateRequest request = new AdminUserCreateRequest();
        request.setUsername("yeni");
        request.setEmail("yeni@example.com");
        request.setPassword("Sifre1234");
        request.setRole(Role.ADMIN);
        request.setAllowedDataTypes(List.of(HealthDataType.MRI, HealthDataType.CT));
        return request;
    }
}
