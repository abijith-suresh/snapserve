package com.snapserve.account;

import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

interface RefreshTokenFamilyRepository extends JpaRepository<RefreshTokenFamily, UUID> {}
