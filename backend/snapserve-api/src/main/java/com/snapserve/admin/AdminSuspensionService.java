package com.snapserve.admin;

import com.snapserve.account.AccountAdminService;
import com.snapserve.account.AccountRole;
import com.snapserve.account.AccountService;
import com.snapserve.provider.ProviderVerificationService;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Suspending a person, across the modules it touches.
 *
 * <p>Their open bookings are left exactly as they are, so reinstating restores everything and the
 * other side can still act on them. What a suspension stops is new activity: logging in, refreshing
 * a session, and booking or being booked.
 */
@Service
public class AdminSuspensionService {

  private final AccountAdminService accountAdmin;
  private final AccountService accounts;
  private final ProviderVerificationService pros;

  AdminSuspensionService(
      AccountAdminService accountAdmin, AccountService accounts, ProviderVerificationService pros) {
    this.accountAdmin = accountAdmin;
    this.accounts = accounts;
    this.pros = pros;
  }

  /**
   * Suspends the account. A booking request locks the customer's row and then the pro's before it
   * checks either for suspension, so this takes the same lock: a request already in progress
   * finishes first and counts as made before the suspension, and any later one is refused. The
   * account is locked before the profile, the order a pro's own profile edit uses.
   *
   * @throws com.snapserve.shared.exception.ApiException as {@link AccountAdminService#suspend}
   */
  @Transactional(isolation = Isolation.READ_COMMITTED)
  public void suspend(UUID accountId) {
    var role = accountAdmin.lockForSuspension(accountId);
    if (role == AccountRole.PROVIDER) {
      pros.holdBookings(accountId);
    } else {
      accounts.lockCustomerForBooking(accountId);
    }
    accountAdmin.suspend(accountId);
  }
}
