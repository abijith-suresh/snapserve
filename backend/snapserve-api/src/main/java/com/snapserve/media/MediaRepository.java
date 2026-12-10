package com.snapserve.media;

import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

interface MediaRepository extends JpaRepository<Media, UUID> {}
