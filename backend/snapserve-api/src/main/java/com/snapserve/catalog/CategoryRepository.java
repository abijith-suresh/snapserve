package com.snapserve.catalog;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

interface CategoryRepository extends JpaRepository<Category, UUID> {

  List<Category> findByActiveTrueOrderBySortOrderAscNameAsc();

  List<Category> findAllByOrderBySortOrderAscNameAsc();

  Optional<Category> findBySlugAndActiveTrue(String slug);
}
