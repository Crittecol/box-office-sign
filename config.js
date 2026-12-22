// Site-wide settings. Most can also be overridden per sign with a URL query
// param (shown in brackets), e.g. ?token=...&page=15
window.SIGN_CONFIG = {
  // Veezi access token. Leave empty and pass ?token=... in the sign URL so it
  // stays out of the public repo. The sign remembers it after the first load.
  VEEZI_TOKEN: "",

  API_BASE: "https://api.us.veezi.com",

  // Posters come from the public ticketing site (the API's poster links 404).
  TICKETING_BASE: "https://ticketing.useast.veezi.com",
  TICKETING_SITE_TOKEN: "ywfef5289a2j9h3n9tgsr4kw84", // [site]

  // Theater time zone. Times are compared and shown in this zone no matter
  // how the player is configured. "" = trust the device.
  TIME_ZONE: "America/New_York", // [tz]

  // Header text. "" = use the site name from Veezi.
  SITE_NAME: "",

  // A showtime stays listed until this many minutes after its pre-show start.
  // Negative values hide it before the show starts.
  KEEP_AFTER_START_MIN: 10, // [keep]

  // Film order: "title" (A–Z) or "time" (next showtime first).
  SORT: "title", // [sort]

  // Show the theater number under each time.
  SHOW_THEATER: true,

  // Include private (rental) sessions.
  SHOW_PRIVATE: false, // [private=1]

  // Seconds each page stays up when the films don't fit on one screen.
  PAGE_SEC: 12, // [page]

  // Seconds between Veezi refreshes.
  REFRESH_SEC: 120, // [refresh]

  // Hours between full page reloads, so the sign picks up new deploys.
  RELOAD_HOURS: 6, // [reload]
};
