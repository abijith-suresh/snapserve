package com.snapserve.demo;

import com.snapserve.provider.WorkingHoursService.Range;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.List;

/**
 * The invented marketplace {@link DemoSeeder} writes: who is in it and what happened between them.
 * Plain values only. Days are relative to the day of seeding (negative is past); the seeder turns
 * them into real times inside each pro's working hours. Every name here is made up.
 */
final class DemoData {

  private DemoData() {}

  /** Shared by every demo account, and public by design: see the README. */
  static final String PASSWORD = "snapserve-demo";

  private static final String DOMAIN = "@demo.snapserve.test";

  static final String CUSTOMER_LOGIN = "customer" + DOMAIN;
  static final String PRO_LOGIN = "pro" + DOMAIN;
  static final String ADMIN_LOGIN = "admin" + DOMAIN;

  static final String ADMIN_NAME = "Demo Admin";

  /** A customer; {@code savedAddress} keeps the address on their profile for next time. */
  record Customer(
      String email,
      String name,
      String city,
      String line1,
      String line2,
      String postalCode,
      boolean savedAddress) {}

  /**
   * A service: {@code price} is the fixed price or the hourly rate, {@code minutes} the fixed
   * length or the shortest booking.
   */
  record Offer(
      String category,
      String title,
      String description,
      boolean hourly,
      int price,
      int minutes,
      boolean active) {}

  /**
   * What the admin has decided about a pro. Only APPROVED pros are listed, so only they have
   * bookings.
   */
  enum Approval {
    APPROVED,
    UNDER_REVIEW,
    SENT_BACK
  }

  /** What the admin asked of the pro who was sent back. */
  static final String SENT_BACK_REASON =
      "Please say which appliances you repair and where you learnt the work, and add a clear"
          + " price for a visit.";

  /**
   * A pro. An approved one is listed unless every offer is paused. No hours means they can't be
   * booked.
   */
  record Pro(
      String email,
      String name,
      String city,
      String headline,
      String bio,
      int years,
      int joinedDaysAgo,
      Approval approval,
      List<Range> hours,
      List<Offer> offers) {}

  /** How a booking ended up. CONFIRMED with a past day is a job waiting to be marked completed. */
  enum State {
    REQUESTED,
    CONFIRMED,
    COMPLETED,
    DECLINED,
    CANCELLED_BY_CUSTOMER,
    CANCELLED_BY_PRO,
    EXPIRED
  }

  /** A review of a completed job; {@code reply} is the pro's answer, if any. */
  record Review(int rating, String comment, String reply, boolean hidden) {}

  /**
   * A booking: {@code offer} is the index into the pro's offers, {@code day} the preferred day
   * relative to today, {@code at} the preferred start, and {@code reason} the decline note or
   * cancellation reason.
   */
  record Job(
      String customer,
      String pro,
      int offer,
      State state,
      int day,
      String at,
      int minutes,
      String note,
      String reason,
      Review review) {

    Job note(String text) {
      return new Job(customer, pro, offer, state, day, at, minutes, text, reason, review);
    }

    Job reason(String text) {
      return new Job(customer, pro, offer, state, day, at, minutes, note, text, review);
    }

    /** Books a length other than the service's own or shortest one (hourly services). */
    Job lasting(int length) {
      return new Job(customer, pro, offer, state, day, at, length, note, reason, review);
    }

    Job rated(int rating, String comment) {
      return withReview(new Review(rating, comment, null, false));
    }

    Job reply(String text) {
      return withReview(new Review(review.rating(), review.comment(), text, false));
    }

    /** An admin took the review out of view. */
    Job hidden() {
      return withReview(new Review(review.rating(), review.comment(), review.reply(), true));
    }

    private Job withReview(Review next) {
      return new Job(customer, pro, offer, state, day, at, minutes, note, reason, next);
    }
  }

  private static final String ANANYA = CUSTOMER_LOGIN;
  private static final String ROHIT = "rohit.menon" + DOMAIN;
  private static final String PRIYA = "priya.nair" + DOMAIN;
  private static final String ARJUN = "arjun.bhat" + DOMAIN;
  private static final String SNEHA = "sneha.kulkarni" + DOMAIN;
  private static final String VIKRAM = "vikram.deshpande" + DOMAIN;
  private static final String MEERA = "meera.joshi" + DOMAIN;
  private static final String FARHAN = "farhan.ali" + DOMAIN;
  private static final String LAKSHMI = "lakshmi.reddy" + DOMAIN;
  private static final String SANDEEP = "sandeep.chowdary" + DOMAIN;

  static final List<Customer> CUSTOMERS =
      List.of(
          new Customer(
              ANANYA,
              "Ananya Iyer",
              "bengaluru",
              "Flat 302, Lakeview Residency",
              "4th Cross, Indiranagar",
              "560038",
              true),
          new Customer(
              ROHIT,
              "Rohit Menon",
              "bengaluru",
              "18, 2nd Main Road",
              "Koramangala 5th Block",
              "560095",
              true),
          new Customer(
              PRIYA,
              "Priya Nair",
              "bengaluru",
              "B-704, Palm Grove Apartments",
              "HSR Layout",
              "560102",
              false),
          new Customer(
              ARJUN, "Arjun Bhat", "bengaluru", "42, 11th Cross", "Malleshwaram", "560003", false),
          new Customer(
              SNEHA, "Sneha Kulkarni", "pune", "A-12, Sahyadri Heights", "Kothrud", "411038", true),
          new Customer(
              VIKRAM, "Vikram Deshpande", "pune", "7, Lane 5, Prabhat Road", null, "411004", false),
          new Customer(
              MEERA, "Meera Joshi", "pune", "Flat 9, Silver Oak Society", "Aundh", "411007", false),
          new Customer(
              FARHAN,
              "Farhan Ali",
              "hyderabad",
              "8-2-120, Road No. 3",
              "Banjara Hills",
              "500034",
              true),
          new Customer(
              LAKSHMI,
              "Lakshmi Reddy",
              "hyderabad",
              "Plot 56, Sri Sai Enclave",
              "Kondapur",
              "500084",
              true),
          new Customer(
              SANDEEP,
              "Sandeep Chowdary",
              "hyderabad",
              "301, Green Meadows",
              "Gachibowli",
              "500032",
              false));

  private static final String RAMESH = PRO_LOGIN;
  private static final String IMRAN = "imran.shaikh" + DOMAIN;
  private static final String KAVITHA = "kavitha.murthy" + DOMAIN;
  private static final String JOSEPH = "joseph.dsouza" + DOMAIN;
  private static final String SURESH = "suresh.naik" + DOMAIN;
  private static final String DEEPAK = "deepak.pawar" + DOMAIN;
  private static final String GANESH = "ganesh.shinde" + DOMAIN;
  private static final String SUNITA = "sunita.jadhav" + DOMAIN;
  private static final String MAHESH = "mahesh.gaikwad" + DOMAIN;
  private static final String SALMA = "salma.begum" + DOMAIN;
  private static final String VENKAT = "venkatesh.rao" + DOMAIN;
  private static final String NAGARAJU = "nagaraju.goud" + DOMAIN;
  private static final String HARPREET = "harpreet.singh" + DOMAIN;
  private static final String MANJU = "manjunath.hegde" + DOMAIN;
  private static final String ABDUL = "abdul.kareem" + DOMAIN;
  private static final String PRAKASH = "prakash.more" + DOMAIN;
  private static final String ANIL = "anil.kumar" + DOMAIN;
  private static final String RAVI = "ravi.teja" + DOMAIN;
  private static final String KIRAN = "kiran.patil" + DOMAIN;
  private static final String SHABANA = "shabana.sheikh" + DOMAIN;
  private static final String FATIMA = "fatima.sheikh" + DOMAIN;
  private static final String NEHA = "neha.kamat" + DOMAIN;
  private static final String DINESH = "dinesh.kulkarni" + DOMAIN;
  private static final String IRFAN = "irfan.pasha" + DOMAIN;

  static final List<Pro> PROS =
      List.of(
          new Pro(
              RAMESH,
              "Ramesh Gowda",
              "bengaluru",
              "Home electrician for wiring, fans and inverter faults",
              "I've been doing house wiring in east Bengaluru since 2012. I test before I quote,"
                  + " carry common switches and MCBs with me, and clean up before I leave. If a"
                  + " repair is enough, I won't sell you a replacement.",
              13,
              640,
              Approval.APPROVED,
              week(1, 6, "09:00-13:00", "14:00-19:00"),
              List.of(
                  fixed(
                      "electrical",
                      "Ceiling fan installation",
                      "Fit and balance one ceiling fan, including the regulator. Fan not included.",
                      450,
                      60),
                  fixed(
                      "electrical",
                      "Switchboard repair",
                      "Replace burnt sockets or switches on one board and check the earthing.",
                      350,
                      30),
                  hourly(
                      "electrical",
                      "Wiring and fault finding",
                      "Tripping MCBs, dead points and new points. Materials billed at cost.",
                      500,
                      60),
                  fixed(
                      "electrical",
                      "Inverter and battery check-up",
                      "Load test, terminal cleaning and water top-up.",
                      600,
                      60))),
          new Pro(
              IMRAN,
              "Imran Shaikh",
              "bengaluru",
              "Leaks, blocked drains and bathroom fittings",
              "Second-generation plumber. I handle apartment bathrooms and kitchens, from a"
                  + " dripping tap to a seepage nobody else could trace. I show you the old part"
                  + " before I fit the new one.",
              9,
              510,
              Approval.APPROVED,
              week(1, 6, "08:30-18:30"),
              List.of(
                  fixed(
                      "plumbing",
                      "Tap or flush repair",
                      "Fix one leaking tap, flush tank or health faucet. Spares extra.",
                      349,
                      30),
                  fixed(
                      "plumbing",
                      "Drain unblocking",
                      "Clear a blocked sink, floor trap or washbasin line.",
                      699,
                      60),
                  hourly(
                      "plumbing",
                      "Bathroom fitting work",
                      "Showers, mixers, geyser connections and concealed leaks.",
                      450,
                      120))),
          new Pro(
              KAVITHA,
              "Kavitha Murthy",
              "bengaluru",
              "Deep cleaning that reaches behind the fridge",
              "I run a small team of three. We bring our own machines and child-safe cleaners, and"
                  + " we walk through the house with you at the end so nothing is missed.",
              7,
              420,
              Approval.APPROVED,
              week(1, 7, "08:00-17:00"),
              List.of(
                  fixed(
                      "cleaning",
                      "Kitchen deep clean",
                      "Chimney exterior, tiles, cabinets outside, sink and counter.",
                      1499,
                      180),
                  fixed(
                      "cleaning",
                      "Bathroom deep clean",
                      "One bathroom: descaling, grout scrub and fittings polish.",
                      599,
                      60),
                  fixed(
                      "cleaning",
                      "2 BHK full home clean",
                      "Floors, windows, fans, bathrooms and kitchen surfaces.",
                      3999,
                      360))),
          new Pro(
              JOSEPH,
              "Joseph D'Souza",
              "bengaluru",
              "Balcony gardens and small lawns, kept alive",
              "Retired from a nursery after eleven years and still happiest with soil under my"
                  + " nails. I'll tell you honestly which plants will survive your balcony.",
              11,
              380,
              Approval.APPROVED,
              week(2, 7, "07:00-12:00", "15:00-18:00"),
              List.of(
                  hourly(
                      "gardening",
                      "Garden upkeep",
                      "Pruning, weeding, repotting and feeding.",
                      300,
                      120),
                  fixed(
                      "gardening",
                      "Balcony garden set-up",
                      "Plan and plant up to ten pots. Plants and pots billed separately.",
                      1200,
                      180))),
          new Pro(
              SURESH,
              "Suresh Naik",
              "bengaluru",
              "Furniture repairs, sliding doors and custom shelves",
              "Carpenter with a small workshop near Jayanagar. Hinges, drawer channels and swollen"
                  + " doors are same-visit jobs; bigger pieces I measure first and build at the"
                  + " shop.",
              16,
              560,
              Approval.APPROVED,
              week(1, 6, "10:00-19:00"),
              List.of(
                  hourly(
                      "carpentry",
                      "Furniture and door repairs",
                      "Hinges, locks, channels, loose joints and doors that stick.",
                      400,
                      60),
                  fixed(
                      "carpentry",
                      "Wall shelf fitting",
                      "Mount up to three ready-made shelves with proper anchors.",
                      550,
                      60))),
          new Pro(
              MANJU,
              "Manjunath Hegde",
              "bengaluru",
              "Washing machine and fridge repair at your door",
              "Trained at an authorised service centre before going independent. I diagnose on"
                  + " site, quote the part price before ordering, and guarantee my repair for 60"
                  + " days.",
              10,
              300,
              Approval.APPROVED,
              week(1, 5, "10:00-18:00"),
              List.of(
                  fixed(
                      "appliance-repair",
                      "Washing machine check and repair",
                      "Diagnosis and minor repair. Parts extra, quoted first.",
                      499,
                      60),
                  fixed(
                      "appliance-repair",
                      "Refrigerator not cooling",
                      "Check gas, thermostat, fan and compressor relay.",
                      649,
                      90))),
          new Pro(
              HARPREET,
              "Harpreet Singh",
              "bengaluru",
              "Room painting with covered furniture and clean edges",
              "My crew paints occupied homes, so we mask, cover and finish one room before opening"
                  + " the next. I help with shade selection and leave you a labelled tin for"
                  + " touch-ups.",
              12,
              450,
              Approval.APPROVED,
              week(1, 6, "09:00-18:00"),
              List.of(
                  fixed(
                      "painting",
                      "Single room repaint",
                      "Up to 12x12 ft: putty touch-up and two coats. Paint billed separately.",
                      3500,
                      480),
                  hourly(
                      "painting",
                      "Touch-ups and damp patches",
                      "Small repairs, stain blocking and patch painting.",
                      350,
                      120))),
          new Pro(
              ABDUL,
              "Abdul Kareem",
              "bengaluru",
              "Cockroach and termite treatment, child and pet safe",
              "Licensed pest control operator. I use gel baits indoors wherever possible so you"
                  + " don't have to empty your kitchen, and I explain what to expect over the next"
                  + " two weeks.",
              8,
              330,
              Approval.APPROVED,
              week(1, 6, "09:00-17:00"),
              List.of(
                  fixed(
                      "pest-control",
                      "Cockroach gel treatment",
                      "Kitchen and bathrooms of up to a 3 BHK, with a 90-day revisit.",
                      899,
                      60),
                  fixed(
                      "pest-control",
                      "Termite inspection and spot treatment",
                      "Find the source and treat affected woodwork.",
                      1800,
                      120))),
          new Pro(
              DEEPAK,
              "Deepak Pawar",
              "pune",
              "Plumbing for societies and flats across west Pune",
              "Fifteen years on pipes, pumps and overhead tanks. Early slots for people who need"
                  + " water back before office.",
              15,
              600,
              Approval.APPROVED,
              week(1, 6, "07:30-16:30"),
              List.of(
                  fixed(
                      "plumbing",
                      "Leak inspection",
                      "Trace a leak or damp wall and tell you what it will take.",
                      299,
                      30),
                  hourly(
                      "plumbing",
                      "General plumbing",
                      "Pipes, valves, pumps, tanks and fittings.",
                      400,
                      60))),
          new Pro(
              SUNITA,
              "Sunita Jadhav",
              "pune",
              "Sofa, carpet and move-in cleaning",
              "I started cleaning homes on my own and now work with my sister. We're punctual, we"
                  + " don't cut corners on corners, and we ask before moving anything precious.",
              6,
              290,
              Approval.APPROVED,
              week(1, 6, "09:00-18:00"),
              List.of(
                  fixed(
                      "cleaning",
                      "Sofa shampooing",
                      "Up to five seats, vacuumed, shampooed and extracted.",
                      899,
                      90),
                  fixed(
                      "cleaning",
                      "Move-in deep clean",
                      "Empty 2 BHK: cupboards inside out, floors, windows and bathrooms.",
                      4499,
                      420),
                  hourly(
                      "cleaning",
                      "Hourly home help",
                      "Dusting, mopping, windows or whatever is on your list.",
                      249,
                      120))),
          new Pro(
              GANESH,
              "Ganesh Shinde",
              "pune",
              "AC servicing, gas refills and cooling problems",
              "Split and window ACs, all common brands. I wash the coils properly, check the"
                  + " drain line and show you the pressure reading before suggesting a refill.",
              9,
              410,
              Approval.APPROVED,
              week(1, 7, "10:00-20:00"),
              List.of(
                  fixed(
                      "appliance-repair",
                      "AC deep service",
                      "Jet wash of indoor and outdoor units for one split AC.",
                      599,
                      60),
                  fixed(
                      "appliance-repair",
                      "AC gas refill",
                      "Leak check, vacuum and refill for one unit.",
                      2600,
                      90))),
          new Pro(
              MAHESH,
              "Mahesh Gaikwad",
              "pune",
              "Modular kitchen fixes and made-to-measure storage",
              "I learnt carpentry from my uncle and specialise in compact flats where every inch"
                  + " matters.",
              14,
              350,
              Approval.APPROVED,
              week(1, 6, "09:30-18:30"),
              List.of(
                  fixed(
                      "carpentry",
                      "Kitchen shutter and hinge service",
                      "Realign shutters, replace up to six hinges. Hardware extra.",
                      750,
                      90),
                  hourly(
                      "carpentry",
                      "Custom carpentry",
                      "Lofts, shoe racks, study tables and repairs.",
                      450,
                      180))),
          // Listed, but has not set any working hours yet, so can't be booked.
          new Pro(
              PRAKASH,
              "Prakash More",
              "pune",
              "Interior painting and waterproofing",
              "Texture walls, terrace waterproofing and full-flat repainting. I'm finishing a long"
                  + " site job and will add my hours once it's done.",
              18,
              210,
              Approval.APPROVED,
              List.of(),
              List.of(
                  fixed(
                      "painting",
                      "Terrace waterproofing visit",
                      "Inspect, measure and seal minor cracks.",
                      1500,
                      120),
                  hourly("painting", "Painting labour", "Skilled painter by the hour.", 300, 240))),
          // Every service paused, so hidden from search.
          new Pro(
              KIRAN,
              "Kiran Patil",
              "pune",
              "Termite and mosquito control for homes",
              "On a break until the new season. Past customers can still find their bookings.",
              5,
              400,
              Approval.APPROVED,
              week(1, 5, "09:00-17:00"),
              List.of(
                  paused(
                      fixed(
                          "pest-control",
                          "Mosquito fogging",
                          "Fogging for a garden or ground floor.",
                          1100,
                          60)),
                  paused(
                      fixed(
                          "pest-control",
                          "Termite barrier treatment",
                          "Drill and inject along walls of one flat.",
                          3200,
                          240)))),
          new Pro(
              SALMA,
              "Salma Begum",
              "hyderabad",
              "Home deep cleaning with an all-women team",
              "Four of us, trained and background-checked by me personally. We clean kitchens after"
                  + " biryani weekends and never flinch.",
              8,
              480,
              Approval.APPROVED,
              week(1, 6, "08:00-18:00"),
              List.of(
                  fixed(
                      "cleaning",
                      "Kitchen and chimney clean",
                      "Degrease chimney filters, hob, tiles and cabinet fronts.",
                      1299,
                      150),
                  fixed(
                      "cleaning",
                      "3 BHK full deep clean",
                      "Every room, bathrooms, balconies, fans and switchboards.",
                      5499,
                      480))),
          new Pro(
              VENKAT,
              "Venkatesh Rao",
              "hyderabad",
              "Electrician for new points, lighting and safety checks",
              "Ex-maintenance electrician at an IT park. Neat concealed work, labelled distribution"
                  + " boards and a written list of anything unsafe I notice.",
              12,
              520,
              Approval.APPROVED,
              week(1, 6, "09:00-18:00"),
              List.of(
                  fixed(
                      "electrical",
                      "Home electrical safety check",
                      "Earthing, MCBs, load and loose connections, with a summary.",
                      799,
                      90),
                  hourly(
                      "electrical",
                      "Lighting and new points",
                      "Downlights, chandeliers, extra sockets.",
                      450,
                      60))),
          new Pro(
              NAGARAJU,
              "Nagaraju Goud",
              "hyderabad",
              "Geyser, microwave and chimney repairs",
              "Small-appliance specialist. Most geyser faults are fixed in one visit because I"
                  + " carry elements and thermostats for the common models.",
              7,
              260,
              Approval.APPROVED,
              week(2, 7, "10:00-19:00"),
              List.of(
                  fixed(
                      "appliance-repair",
                      "Geyser repair",
                      "Element, thermostat or wiring fault. Parts extra.",
                      399,
                      60),
                  fixed(
                      "appliance-repair",
                      "Microwave repair",
                      "Diagnosis and minor repair at home.",
                      450,
                      60))),
          new Pro(
              ANIL,
              "Anil Kumar",
              "hyderabad",
              "Terrace and villa garden maintenance",
              "I look after gardens in Jubilee Hills and Gachibowli: drip lines, lawn care and"
                  + " seasonal flowering plants.",
              10,
              310,
              Approval.APPROVED,
              week(1, 6, "06:30-11:30", "16:00-18:30"),
              List.of(
                  hourly(
                      "gardening",
                      "Villa garden care",
                      "Mowing, trimming, feeding and drip line checks.",
                      350,
                      120),
                  fixed(
                      "gardening",
                      "Drip irrigation set-up",
                      "Lay and test drip lines for up to 25 plants. Kit extra.",
                      1800,
                      180))),
          new Pro(
              RAVI,
              "Ravi Teja",
              "hyderabad",
              "Bathroom leaks and water pressure problems",
              "Plumber for high-rise flats. I work with your society's maintenance desk so the"
                  + " water shut-off is sorted before I arrive.",
              6,
              190,
              Approval.APPROVED,
              week(1, 6, "09:00-19:00"),
              List.of(
                  fixed(
                      "plumbing",
                      "Shower and pressure fix",
                      "Clean or replace aerators, cartridges and shower heads.",
                      449,
                      60),
                  hourly(
                      "plumbing",
                      "Plumbing by the hour",
                      "Anything with a pipe attached.",
                      380,
                      60))),
          // Brand new: no reviews and no bookings yet.
          new Pro(
              SHABANA,
              "Shabana Sheikh",
              "hyderabad",
              "Wall painting and stencil feature walls",
              "Newly on SnapServe after painting with my family's contracting firm. I love a good"
                  + " accent wall and I turn up when I say I will.",
              4,
              2,
              Approval.APPROVED,
              week(1, 6, "10:00-17:00"),
              List.of(
                  fixed(
                      "painting",
                      "Feature wall design",
                      "One accent wall with stencil or two-tone finish. Paint extra.",
                      2200,
                      240),
                  hourly(
                      "painting",
                      "Colour consultation and painting",
                      "Pick shades with me, then I paint.",
                      320,
                      120))),
          // Set up, and waiting for the admin.
          new Pro(
              FATIMA,
              "Fatima Sheikh",
              "bengaluru",
              "Sofa and mattress cleaning with fabric-safe products",
              "I worked for a cleaning service for five years and now take bookings myself. I test"
                  + " a hidden patch before I wash anything.",
              5,
              2,
              Approval.UNDER_REVIEW,
              week(1, 6, "09:00-17:00"),
              List.of(
                  fixed(
                      "cleaning",
                      "Mattress shampooing",
                      "One double mattress, vacuumed, shampooed and extracted.",
                      749,
                      90))),
          new Pro(
              NEHA,
              "Neha Kamat",
              "bengaluru",
              "Pest control for flats and small offices",
              "Six years with a pest control company before starting on my own. I inspect first and"
                  + " tell you what needs treating and what only needs sealing.",
              6,
              1,
              Approval.UNDER_REVIEW,
              week(1, 6, "09:00-18:00"),
              List.of(
                  fixed(
                      "pest-control",
                      "Home pest inspection",
                      "Every room checked, with a short written plan.",
                      499,
                      60))),
          new Pro(
              DINESH,
              "Dinesh Kulkarni",
              "pune",
              "Carpentry repairs and flat-pack assembly",
              "I assemble, fix and adjust furniture, mostly in Kothrud and Aundh. Evenings and"
                  + " weekends suit me best.",
              5,
              1,
              Approval.UNDER_REVIEW,
              week(1, 7, "16:00-20:00"),
              List.of(
                  hourly(
                      "carpentry",
                      "Assembly and small repairs",
                      "Beds, wardrobes, tables and loose fittings.",
                      350,
                      60))),
          // Sent back to say more.
          new Pro(
              IRFAN,
              "Irfan Pasha",
              "hyderabad",
              "Repairs",
              "I fix things at home.",
              3,
              4,
              Approval.SENT_BACK,
              week(1, 6, "10:00-18:00"),
              List.of(
                  fixed("appliance-repair", "Repair visit", "Call me for any repair.", 300, 60))));

  static final List<Job> JOBS = jobs();

  private static List<Job> jobs() {
    var jobs = new ArrayList<Job>();

    // The demo pro: requests to answer, jobs coming up, jobs to mark completed, and a history.
    jobs.add(
        job(ANANYA, RAMESH, 0, State.REQUESTED, 3, "10:00")
            .note("The bedroom fan wobbles and hums. I've bought the new one already."));
    jobs.add(
        job(PRIYA, RAMESH, 2, State.REQUESTED, 4, "15:00")
            .lasting(120)
            .note("MCB trips whenever the geyser and microwave run together."));
    jobs.add(
        job(ARJUN, RAMESH, 1, State.REQUESTED, 6, "09:30")
            .note("Two sockets near the TV have stopped working."));
    jobs.add(
        job(ROHIT, RAMESH, 3, State.CONFIRMED, 1, "11:00")
            .note("Inverter backup has dropped to barely twenty minutes."));
    jobs.add(job(PRIYA, RAMESH, 0, State.CONFIRMED, 5, "17:00"));
    jobs.add(
        job(ANANYA, RAMESH, 2, State.CONFIRMED, 9, "14:00")
            .note("Want two extra points in the study, near the window."));
    jobs.add(
        job(ANANYA, RAMESH, 1, State.CONFIRMED, -1, "16:00")
            .note("Hall switchboard sparks when the light is turned on."));
    jobs.add(job(ARJUN, RAMESH, 0, State.CONFIRMED, -3, "10:00"));
    jobs.add(
        job(ROHIT, RAMESH, 2, State.DECLINED, 2, "18:00")
            .lasting(180)
            .note("Full rewiring estimate for a 2 BHK.")
            .reason(
                "A full rewire needs a site visit first, and I'm booked through that evening."));
    jobs.add(
        job(ROHIT, RAMESH, 0, State.COMPLETED, -9, "09:30")
            .rated(5, "Fan is silent now. He noticed a loose hook and fixed that too."));
    jobs.add(
        job(PRIYA, RAMESH, 2, State.COMPLETED, -21, "11:00")
            .lasting(150)
            .rated(5, "Traced a short that two others had given up on, and explained it simply.")
            .reply("Thank you! That junction box was well hidden. Glad it's sorted."));
    jobs.add(
        job(ARJUN, RAMESH, 1, State.COMPLETED, -34, "15:00")
            .rated(4, "Good work and fair price. Came about twenty minutes late."));
    jobs.add(
        job(ANANYA, RAMESH, 3, State.COMPLETED, -48, "10:00")
            .rated(5, "Very patient, showed me how to check the water level myself.")
            .reply("Happy to help. Top it up every couple of months and it'll last."));
    jobs.add(
        job(ROHIT, RAMESH, 2, State.COMPLETED, -63, "14:00")
            .rated(4, "Neat job on the new kitchen points. Left a little dust behind."));
    jobs.add(
        job(PRIYA, RAMESH, 0, State.COMPLETED, -80, "17:00")
            .rated(5, "Quick, tidy and polite. Already saved for next time."));
    jobs.add(
        job(ARJUN, RAMESH, 1, State.COMPLETED, -97, "11:00")
            .rated(3, "Fixed the socket, but I had to follow up once as it came loose.")
            .reply(
                "Sorry about that, Arjun. The plate was cracked; I've started carrying spares."));
    jobs.add(
        job(ROHIT, RAMESH, 0, State.COMPLETED, -120, "09:00")
            .rated(1, "Total fraud!!! Don't book him. Call my cousin instead.")
            .hidden());

    // The demo customer with other pros: something in every group.
    jobs.add(
        job(ANANYA, IMRAN, 2, State.REQUESTED, 5, "10:30")
            .note("Please replace the bathroom mixer. Water is shut off from the terrace valve."));
    jobs.add(
        job(ANANYA, KAVITHA, 0, State.CONFIRMED, 2, "09:00")
            .note("Please bring a ladder for the top cabinets."));
    jobs.add(
        job(ANANYA, IMRAN, 1, State.COMPLETED, -6, "11:00")
            .note("Kitchen sink draining very slowly."));
    jobs.add(job(ANANYA, JOSEPH, 0, State.COMPLETED, -13, "08:00"));
    jobs.add(
        job(ANANYA, KAVITHA, 1, State.COMPLETED, -27, "14:00")
            .rated(5, "The grout looks new again. Worth every rupee.")
            .reply("Thank you, Ananya! A weekly wipe will keep it that way."));
    jobs.add(
        job(ANANYA, MANJU, 0, State.DECLINED, -8, "12:00")
            .note("Washing machine stops mid-cycle.")
            .reason("I don't have the board for that model in stock this week. Sorry!"));
    jobs.add(
        job(ANANYA, HARPREET, 1, State.CANCELLED_BY_CUSTOMER, -15, "10:00")
            .reason("The damp patch dried out; we'll repaint later in the year."));
    jobs.add(
        job(ANANYA, ABDUL, 0, State.CANCELLED_BY_PRO, -19, "15:00")
            .reason("My two-wheeler broke down on the way. Please pick another time."));
    jobs.add(
        job(ANANYA, SURESH, 0, State.EXPIRED, -11, "17:00")
            .note("Wardrobe door has come off one hinge."));

    // Everyone else.
    jobs.add(
        job(ROHIT, IMRAN, 0, State.COMPLETED, -18, "09:00")
            .rated(5, "Came the same morning and the drip is gone."));
    jobs.add(
        job(PRIYA, IMRAN, 2, State.COMPLETED, -40, "14:00")
            .rated(4, "Solid work on the geyser line. Price was as quoted."));
    jobs.add(
        job(ARJUN, IMRAN, 1, State.COMPLETED, -71, "16:00")
            .rated(5, "Showed me the clump he pulled out. Grim, but impressive.")
            .reply("Haha, a mesh over the drain will save you the next visit!"));
    jobs.add(
        job(PRIYA, KAVITHA, 2, State.COMPLETED, -16, "09:00")
            .rated(5, "Three people, six hours, a house that smells wonderful."));
    jobs.add(
        job(ROHIT, KAVITHA, 0, State.COMPLETED, -52, "10:00")
            .rated(4, "Very thorough. Took a bit longer than expected."));
    jobs.add(
        job(ARJUN, KAVITHA, 1, State.COMPLETED, -88, "11:00")
            .rated(5, "Booked for my parents' visit and they asked for the number."));
    jobs.add(
        job(ROHIT, JOSEPH, 1, State.COMPLETED, -33, "07:30")
            .rated(5, "My tulsi and curry leaf have never looked better."));
    jobs.add(
        job(PRIYA, JOSEPH, 0, State.COMPLETED, -75, "15:00")
            .rated(4, "Knows his plants. Do tell him about your watering habits honestly."));
    jobs.add(
        job(ARJUN, SURESH, 0, State.COMPLETED, -24, "10:30")
            .lasting(90)
            .rated(4, "Both sliding doors glide now. Would book again."));
    jobs.add(
        job(ROHIT, SURESH, 1, State.COMPLETED, -58, "17:00")
            .rated(5, "Shelves are dead level and the wall isn't a mess.")
            .reply("Level is my pride, sir. Enjoy the books."));
    jobs.add(
        job(PRIYA, MANJU, 1, State.COMPLETED, -29, "12:00")
            .rated(5, "Fridge was cold again within the hour. Honest about the part price."));
    jobs.add(
        job(ARJUN, MANJU, 0, State.COMPLETED, -66, "10:30")
            .rated(3, "Repair worked but the visit got moved once."));
    jobs.add(
        job(ROHIT, HARPREET, 0, State.COMPLETED, -45, "09:00")
            .rated(4, "Clean edges and no paint on the floor. Second coat ran into the next day."));
    jobs.add(
        job(PRIYA, ABDUL, 0, State.COMPLETED, -37, "11:30")
            .rated(5, "Two weeks on and not a single cockroach."));
    jobs.add(
        job(ARJUN, ABDUL, 1, State.COMPLETED, -90, "14:00")
            .rated(4, "Explained where the termites were coming from. Smell faded by evening."));

    jobs.add(
        job(SNEHA, DEEPAK, 0, State.COMPLETED, -12, "08:00")
            .rated(4, "Found the leak behind the wall without breaking half of it."));
    jobs.add(
        job(VIKRAM, DEEPAK, 1, State.COMPLETED, -44, "07:30")
            .rated(5, "Pump was running again before my morning meeting.")
            .reply("Early start pays off. Thank you, Vikram."));
    jobs.add(
        job(MEERA, DEEPAK, 1, State.COMPLETED, -92, "09:00")
            .lasting(120)
            .rated(4, "Dependable. Third time we've called him."));
    jobs.add(
        job(SNEHA, SUNITA, 0, State.COMPLETED, -20, "10:00")
            .rated(5, "Our beige sofa is beige again!"));
    jobs.add(
        job(MEERA, SUNITA, 1, State.COMPLETED, -55, "09:00")
            .rated(5, "Moved in the same evening. Even the window tracks were spotless.")
            .reply("Welcome to your new home, Meera!"));
    jobs.add(
        job(VIKRAM, SUNITA, 2, State.COMPLETED, -73, "14:00")
            .lasting(180)
            .rated(3, "Good cleaning, though we'd hoped to fit the balcony in too."));
    jobs.add(
        job(VIKRAM, GANESH, 0, State.COMPLETED, -17, "18:00")
            .rated(5, "Cooling is back to how it was on day one."));
    jobs.add(
        job(SNEHA, GANESH, 1, State.COMPLETED, -39, "11:00")
            .rated(4, "Showed the gauge readings before and after. No upselling."));
    jobs.add(
        job(MEERA, GANESH, 0, State.COMPLETED, -100, "16:00")
            .rated(2, "Water still dripped from the indoor unit the next day.")
            .reply("The drain pipe had a sag I missed. Message me and I'll redo it free."));
    jobs.add(
        job(SNEHA, MAHESH, 0, State.COMPLETED, -26, "10:00")
            .rated(5, "Every shutter closes softly now. Lovely work."));
    jobs.add(
        job(VIKRAM, KIRAN, 0, State.COMPLETED, -110, "10:00")
            .rated(4, "Noticeably fewer mosquitoes for a few weeks."));
    jobs.add(
        job(SNEHA, DEEPAK, 1, State.REQUESTED, 7, "08:30")
            .note("Overhead tank valve isn't closing fully."));
    jobs.add(job(MEERA, GANESH, 0, State.CONFIRMED, 4, "12:00"));
    jobs.add(
        job(VIKRAM, MAHESH, 1, State.CANCELLED_BY_CUSTOMER, 8, "11:00")
            .reason("Travelling that week. Will book again."));

    jobs.add(
        job(FARHAN, SALMA, 0, State.COMPLETED, -14, "10:00")
            .rated(5, "The chimney filters were unrecognisable. Superb team."));
    jobs.add(
        job(LAKSHMI, SALMA, 1, State.COMPLETED, -50, "08:00")
            .rated(5, "Got the whole flat ready before my in-laws arrived. Kind and efficient.")
            .reply("Thank you, Lakshmi garu. Happy to come again before their next visit."));
    jobs.add(
        job(SANDEEP, SALMA, 0, State.COMPLETED, -83, "13:00")
            .rated(4, "Great clean. Booking the weekend slot takes some planning."));
    jobs.add(
        job(LAKSHMI, VENKAT, 0, State.COMPLETED, -23, "11:00")
            .rated(5, "Found two unsafe joints and gave a clear written list."));
    jobs.add(
        job(FARHAN, VENKAT, 1, State.COMPLETED, -61, "15:00")
            .lasting(180)
            .rated(5, "Downlights are perfectly aligned. Very professional."));
    jobs.add(
        job(SANDEEP, VENKAT, 1, State.COMPLETED, -105, "09:00")
            .rated(4, "Good work, reasonably priced."));
    jobs.add(
        job(SANDEEP, NAGARAJU, 0, State.COMPLETED, -31, "17:00")
            .rated(4, "Hot water again in under an hour."));
    jobs.add(
        job(FARHAN, ANIL, 0, State.COMPLETED, -10, "07:00")
            .rated(5, "The lawn has recovered and the drip line finally works."));
    jobs.add(
        job(LAKSHMI, ANIL, 1, State.COMPLETED, -68, "16:00")
            .rated(3, "Set-up works, but one emitter clogged within a week."));
    jobs.add(
        job(LAKSHMI, RAVI, 0, State.COMPLETED, -42, "10:00")
            .rated(2, "Pressure improved only a little and the visit started late."));
    jobs.add(
        job(SANDEEP, RAVI, 1, State.REQUESTED, 6, "14:00")
            .note("Low pressure in the second bathroom."));
    jobs.add(job(FARHAN, VENKAT, 0, State.CONFIRMED, 3, "09:00"));
    return List.copyOf(jobs);
  }

  private static Job job(String customer, String pro, int offer, State state, int day, String at) {
    return new Job(customer, pro, offer, state, day, at, 0, null, null, null);
  }

  private static Offer fixed(
      String category, String title, String description, int price, int minutes) {
    return new Offer(category, title, description, false, price, minutes, true);
  }

  private static Offer hourly(
      String category, String title, String description, int rate, int minimum) {
    return new Offer(category, title, description, true, rate, minimum, true);
  }

  private static Offer paused(Offer offer) {
    return new Offer(
        offer.category(),
        offer.title(),
        offer.description(),
        offer.hourly(),
        offer.price(),
        offer.minutes(),
        false);
  }

  /** The same ranges on every weekday from {@code first} to {@code last} (1 is Monday). */
  private static List<Range> week(int first, int last, String... ranges) {
    var hours = new ArrayList<Range>();
    for (int day = first; day <= last; day++) {
      for (var range : ranges) {
        var ends = range.split("-");
        hours.add(new Range(day, LocalTime.parse(ends[0]), LocalTime.parse(ends[1])));
      }
    }
    return List.copyOf(hours);
  }
}
