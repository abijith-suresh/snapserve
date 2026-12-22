package com.snapserve.account;

import com.snapserve.account.RefreshTokenFamily.RevocationReason;
import com.snapserve.shared.Paging;
import com.snapserve.shared.exception.ApiException;
import java.time.Clock;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * What an admin may do with accounts: find them, suspend them and reinstate them. Suspending ends
 * every session in the same transaction. Access tokens already issued are not recalled; they lapse
 * within their short lifetime.
 */
@Service
public class AccountAdminService {

  public static final int MAX_QUERY_LENGTH = 100;

  static final String NOT_FOUND = "There is no such account";
  static final String ADMIN_PROTECTED = "Admins can’t be suspended";

  private final AccountRepository accounts;
  private final RefreshTokenFamilyRepository families;
  private final JdbcClient jdbc;
  private final Clock clock;

  AccountAdminService(
      AccountRepository accounts,
      RefreshTokenFamilyRepository families,
      JdbcClient jdbc,
      Clock clock) {
    this.accounts = accounts;
    this.families = families;
    this.jdbc = jdbc;
    this.clock = clock;
  }

  /**
   * Locks an account that is about to be suspended, so a login, password change or reset of it
   * queues behind the suspension. Take it before anything else is read in the transaction.
   *
   * @return the account's role
   * @throws ApiException 404 when there is no such account; 409 for an admin, so nobody can lock
   *     themselves or each other out
   */
  @Transactional(propagation = Propagation.MANDATORY)
  public AccountRole lockForSuspension(UUID id) {
    var account = load(id);
    if (account.role() == AccountRole.ADMIN) {
      throw new ApiException(HttpStatus.CONFLICT, ADMIN_PROTECTED);
    }
    return account.role();
  }

  /**
   * Suspends the account and revokes every session it has. Repeating it changes nothing.
   *
   * @throws ApiException as {@link #lockForSuspension}
   */
  @Transactional
  public void suspend(UUID id) {
    var account = load(id);
    if (account.role() == AccountRole.ADMIN) {
      throw new ApiException(HttpStatus.CONFLICT, ADMIN_PROTECTED);
    }
    var now = clock.instant();
    account.suspend(now);
    families.revokeAllLive(id, now, RevocationReason.ACCOUNT_SUSPENDED);
  }

  /**
   * Lets the account log in again. Sessions revoked by the suspension stay revoked.
   *
   * @throws ApiException 404 when there is no such account
   */
  @Transactional
  public void reinstate(UUID id) {
    load(id).reinstate();
  }

  /**
   * One page of accounts, newest first.
   *
   * @param query part of a name or email, or blank for everyone
   * @param role the role to keep, or null for every role
   * @param suspended true for suspended accounts only, false for active only, null for both
   */
  @Transactional(readOnly = true)
  public Paging.Page<AdminAccount> search(
      String query, AccountRole role, Boolean suspended, Paging paging) {
    var text = query == null ? "" : query.strip();
    if (text.length() > MAX_QUERY_LENGTH) {
      var message = "Use at most " + MAX_QUERY_LENGTH + " characters";
      throw new ApiException(
          HttpStatus.BAD_REQUEST, "Request validation failed", Map.of("q", message));
    }
    var where = new StringBuilder(" WHERE TRUE");
    var params = new HashMap<String, Object>();
    if (!text.isEmpty()) {
      where.append(" AND (display_name ILIKE :q ESCAPE '\\' OR email ILIKE :q ESCAPE '\\')");
      var escaped = text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
      params.put("q", "%" + escaped + "%");
    }
    if (role != null) {
      where.append(" AND role = :role");
      params.put("role", role.name());
    }
    if (suspended != null) {
      where.append(suspended ? " AND suspended_at IS NOT NULL" : " AND suspended_at IS NULL");
    }
    long total =
        jdbc.sql("SELECT count(*) FROM accounts" + where).params(params).query(Long.class).single();
    if (total == 0 || paging.offset() >= total) {
      return paging.page(List.of(), total);
    }
    params.put("limit", paging.size());
    params.put("offset", paging.offset());
    var items =
        jdbc.sql(
                "SELECT id, display_name, email, role, photo_media_id, suspended_at, created_at"
                    + " FROM accounts"
                    + where
                    + " ORDER BY created_at DESC, id LIMIT :limit OFFSET :offset")
            .params(params)
            .query((rs, n) -> {
              var suspendedAt = rs.getObject("suspended_at", OffsetDateTime.class);
              return new AdminAccount(
                  rs.getObject("id", UUID.class),
                  rs.getString("display_name"),
                  rs.getString("email"),
                  AccountRole.valueOf(rs.getString("role")),
                  rs.getObject("photo_media_id", UUID.class),
                  suspendedAt == null ? null : suspendedAt.toInstant(),
                  rs.getObject("created_at", OffsetDateTime.class).toInstant());
            })
            .list();
    return paging.page(items, total);
  }

  /** How many accounts hold each role, and how many of them are suspended. One query. */
  @Transactional(readOnly = true)
  public List<RoleCount> countsByRole() {
    return jdbc.sql(
            "SELECT role, count(*) AS total, count(suspended_at) AS suspended"
                + " FROM accounts GROUP BY role")
        .query((rs, n) ->
            new RoleCount(
                AccountRole.valueOf(rs.getString("role")),
                rs.getLong("total"),
                rs.getLong("suspended")))
        .list();
  }

  private Account load(UUID id) {
    return accounts
        .findByIdForUpdate(id)
        .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, NOT_FOUND));
  }

  /** An account as an admin sees it. {@code suspendedAt} is null for an active account. */
  public record AdminAccount(
      UUID id,
      String displayName,
      String email,
      AccountRole role,
      UUID photoMediaId,
      Instant suspendedAt,
      Instant createdAt) {}

  public record RoleCount(AccountRole role, long total, long suspended) {}
}
