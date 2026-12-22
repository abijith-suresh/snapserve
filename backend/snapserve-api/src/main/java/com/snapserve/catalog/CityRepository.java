package com.snapserve.catalog;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

interface CityRepository extends JpaRepository<City, UUID> {

  List<City> findByActiveTrueOrderBySortOrderAscNameAsc();

  List<City> findAllByOrderBySortOrderAscNameAsc();

  Optional<City> findBySlugAndActiveTrue(String slug);
}
