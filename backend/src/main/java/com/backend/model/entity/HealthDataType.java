package com.backend.model.entity;

public enum HealthDataType {
    ULTRASOUND,
    PULSE_OXIMETER,
    MRI,
    ECG,
    CT;

    /** Bu veri türüne erişimi temsil eden Spring Security yetkisinin adı. */
    public String authority() {
        return "DATA_TYPE_" + name();
    }
}
