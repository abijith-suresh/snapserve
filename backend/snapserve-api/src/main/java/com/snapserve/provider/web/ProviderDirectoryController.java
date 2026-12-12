package com.snapserve.provider.web;

import com.snapserve.provider.ProviderDirectory;
import com.snapserve.provider.ProviderDirectory.SearchCriteria;
import com.snapserve.provider.ProviderSort;
import com.snapserve.shared.Paging;
import com.snapserve.shared.exception.ApiException;
import com.snapserve.shared.web.ApiProblem;
import com.snapserve.shared.web.PageResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping(path = "/api/v1/providers", produces = MediaType.APPLICATION_JSON_VALUE)
@Tag(name = "Discovery", description = "Finding pros: search and public pages. No account needed")
class ProviderDirectoryController {

  static final int DEFAULT_PAGE_SIZE = 12;
  static final int MAX_PAGE_SIZE = 48;
  static final String NOT_FOUND = "There is no such pro";

  private final ProviderDirectory directory;

  ProviderDirectoryController(ProviderDirectory directory) {
    this.directory = directory;
  }

  @GetMapping
  @Operation(
      operationId = "searchProviders",
      summary = "Search listed pros",
      description =
          "Only pros who finished onboarding, have an active service and aren't suspended are"
              + " listed. Filters combine.")
  @ApiResponse(responseCode = "200", description = "One page of pros")
  @ApiResponse(
      responseCode = "400",
      description =
          "An unknown category or city, over-long keywords, or a bad page; see fieldErrors",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  PageResponse<ProviderCardResponse> search(
      @Parameter(description = "Category slug", example = "plumbing")
          @RequestParam(required = false)
          String category,
      @Parameter(description = "City slug", example = "kochi") @RequestParam(required = false)
          String city,
      @Parameter(
              description =
                  "Keywords. Every word must appear in the pro's name, headline or a service"
                      + " title")
          @RequestParam(required = false)
          String q,
      @Parameter(description = "Default RECOMMENDED") @RequestParam(required = false)
          ProviderSort sort,
      @Parameter(description = "Page number, from 0") @RequestParam(required = false) Integer page,
      @Parameter(description = "Page size, 1 to 48; default 12") @RequestParam(required = false)
          Integer size) {
    var paging = Paging.of(page, size, DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE);
    return PageResponse.from(
        directory.search(new SearchCriteria(category, city, q, sort), paging),
        ProviderCardResponse::from);
  }

  @GetMapping("/{providerId}")
  @Operation(operationId = "getProvider", summary = "A listed pro's public page")
  @ApiResponse(responseCode = "200", description = "The pro")
  @ApiResponse(
      responseCode = "404",
      description = "No such pro, or the pro isn't listed",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  PublicProviderResponse provider(@PathVariable UUID providerId) {
    return directory
        .profile(providerId)
        .map(PublicProviderResponse::from)
        .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, NOT_FOUND));
  }
}
