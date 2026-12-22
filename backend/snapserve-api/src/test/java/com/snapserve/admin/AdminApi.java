package com.snapserve.admin;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.snapserve.support.TestAccounts.SignedIn;
import java.nio.charset.StandardCharsets;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/** Calls the API as one signed-in account, for the admin tests. */
record AdminApi(MockMvc mockMvc, SignedIn account) {

  ResultActions get_(String path) throws Exception {
    return send(get(path));
  }

  ResultActions put_(String path) throws Exception {
    return send(put(path));
  }

  ResultActions delete_(String path) throws Exception {
    return send(delete(path));
  }

  ResultActions putJson(String path, String body) throws Exception {
    return send(put(path).contentType(MediaType.APPLICATION_JSON).content(body));
  }

  ResultActions postJson(String path, String body) throws Exception {
    return send(post(path).contentType(MediaType.APPLICATION_JSON).content(body));
  }

  ResultActions patchJson(String path, String body) throws Exception {
    return send(patch(path).contentType(MediaType.APPLICATION_JSON).content(body));
  }

  /** The body of a 200, to read with {@link JsonPath}. */
  String json(String path) throws Exception {
    return body(get_(path).andExpect(status().isOk()));
  }

  static String body(ResultActions actions) throws Exception {
    return actions.andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
  }

  private ResultActions send(MockHttpServletRequestBuilder request) throws Exception {
    return mockMvc.perform(request.header(HttpHeaders.AUTHORIZATION, account.bearer()));
  }
}
