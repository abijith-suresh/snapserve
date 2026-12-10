package com.snapserve.account;

import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

interface CustomerProfileRepository extends JpaRepository<CustomerProfile, UUID> {}
