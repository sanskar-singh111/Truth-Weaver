// A source's type from its address, using the fixed lists below. It is a label derived from
// the URL, not a judgement of the article. A domain on no list is "other".

import type { SourceType } from "./sourceOrder";

const SOCIAL_MEDIA_DOMAINS = [
  "facebook.com", "fb.com", "fb.watch", "x.com", "twitter.com", "instagram.com", "threads.net", "threads.com", "tiktok.com",
  "youtube.com", "youtu.be", "reddit.com", "linkedin.com", "pinterest.com", "tumblr.com", "snapchat.com",
  "t.me", "telegram.org", "whatsapp.com", "quora.com", "vk.com", "weibo.com", "bsky.app", "mastodon.social",
  "sharechat.com", "koo.in",
];
// Exported for the caption search, which is limited to these sites (see server.ts)
export const FACT_CHECK_DOMAINS = [
  "snopes.com", "factcheck.org", "politifact.com", "fullfact.org", "leadstories.com", "checkyourfact.com",
  "truthorfiction.com", "africacheck.org", "factcheck.afp.com", "quoteinvestigator.com", "hoax-slayer.net",
  "healthfeedback.org", "sciencefeedback.co", "climatefeedback.org", "factcheckni.org", "maldita.es", "newtral.es",
  "chequeado.com", "aosfatos.org", "verafiles.org", "pesacheck.org", "dubawa.org", "teyit.org", "misbar.com",
  "stopfake.org", "faktisk.no",
  // India
  "altnews.in", "boomlive.in", "factly.in", "factcrescendo.com", "vishvasnews.com", "newschecker.in",
  "factchecker.in", "dfrac.org", "smhoaxslayer.com", "youturn.in", "thip.media", "digiteye.in", "logicallyfacts.com",
  // The Press Information Bureau's fact-check unit (its portal; pib.gov.in itself is official)
  "factcheck.pib.gov.in",
];
// Sites whose name says "fact check" but that are not fact-checkers: they rate outlets rather
// than check claims, so they are typed "other"
const NOT_FACT_CHECKERS = ["mediabiasfactcheck.com"];
// Fact-check desks that sit under a news site's path, as host + path, where the path does not
// say "fact-check" in a way the pattern in classifySourceType catches (that pattern already
// covers desks such as reuters.com/fact-check and indiatoday.in/fact-check)
const FACT_CHECK_DESKS = [
  "apnews.com/hub/ap-fact-check",
  "timesofindia.indiatimes.com/times-fact-check",
  "theguardian.com/news/reality-check",
  "correctiv.org/faktencheck",
];
// Government, courts, police, parliaments, bodies such as the UN or WHO, and sports governing
// bodies. Most government sites are caught by their domain ending (see classifySourceType);
// these are the ones that are not.
const OFFICIAL_DOMAINS = [
  "un.org", "unesco.org", "who.int", "europa.eu", "worldbank.org", "imf.org", "oecd.org", "wto.org",
  "nato.int", "esa.int", "icj-cij.org", "interpol.int", "unicef.org", "unhcr.org", "ohchr.org",
  "sansad.in", "parliament.uk", "judiciary.uk", "police.uk",
  // Sports governing bodies
  "icc-cricket.com", "bcci.tv", "fifa.com", "uefa.com", "olympics.com", "worldathletics.org", "itftennis.com",
  "fiba.basketball", "worldrugby.org", "the-aiff.com", "fih.hockey",
];
// Exported for the outlet site search, which looks up a news outlet's own post on its own site (see server.ts)
export const NEWS_DOMAINS = [
  "reuters.com", "apnews.com", "bbc.com", "bbc.co.uk", "nytimes.com", "washingtonpost.com", "theguardian.com",
  "wsj.com", "ft.com", "bloomberg.com", "economist.com", "cnn.com", "nbcnews.com", "cbsnews.com", "abcnews.go.com",
  "npr.org", "pbs.org", "usatoday.com", "latimes.com", "time.com", "aljazeera.com", "dw.com", "france24.com",
  "cnbc.com", "thehindu.com", "indianexpress.com", "hindustantimes.com", "indiatimes.com", "ndtv.com",
  "indiatoday.in", "news18.com", "thequint.com", "scroll.in", "thewire.in", "theprint.in", "livemint.com",
  "firstpost.com", "deccanherald.com", "telegraphindia.com", "business-standard.com", "newsmobile.in", "reporters-collective.in",
  "ptinews.com", "aninews.in", "india.com", "zeenews.india.com", "timesofindia.indiatimes.com", "thehansindia.com",
  "aajtak.in", "bhaskar.com", "jagran.com", "amarujala.com", "abplive.com", "livehindustan.com", "news24online.com",
  "oneindia.com", "tribuneindia.com", "newindianexpress.com", "freepressjournal.in", "outlookindia.com",
  "economictimes.com", "financialexpress.com", "moneycontrol.com", "republicworld.com", "wionews.com",
  "dnaindia.com", "mid-day.com", "siasat.com", "thestatesman.com", "abc.net.au", "cbc.ca", "straitstimes.com", "scmp.com", "japantimes.co.jp",
  "foxnews.com", "nypost.com", "axios.com", "politico.com", "politico.eu", "thehill.com", "newsweek.com", "msnbc.com",
  "independent.co.uk", "telegraph.co.uk", "thetimes.co.uk", "sky.com", "euronews.com", "afp.com", "rfi.fr", "lemonde.fr",
  "spiegel.de", "nikkei.com", "etvbharat.com", "asianetnews.com", "timesnownews.com", "timesnowhindi.com", "newsx.com",
  "lokmat.com", "patrika.com", "deccanchronicle.com", "theweek.in", "newsbytesapp.com", "livelaw.in", "barandbench.com",
  // Sports
  "espncricinfo.com", "cricinfo.com", "cricbuzz.com", "espn.com", "espn.in", "espn.co.uk", "skysports.com", "goal.com",
  "theathletic.com", "cbssports.com", "si.com", "eurosport.com", "marca.com", "lequipe.fr", "sportingnews.com",
  // Business
  "forbes.com", "fortune.com", "businessinsider.com", "marketwatch.com", "barrons.com", "businesstoday.in",
  "thehindubusinessline.com", "finance.yahoo.com", "cnbctv18.com", "ndtvprofit.com", "nikkei.asia",
  // India
  "thenewsminute.com", "newslaundry.com", "onmanorama.com", "manoramaonline.com", "mathrubhumi.com", "loksatta.com",
  "anandabazar.com", "indiatvnews.com", "ianslive.in", "downtoearth.org.in",
  // United States
  "theatlantic.com", "newyorker.com", "propublica.org", "csmonitor.com", "vox.com", "bostonglobe.com",
  "chicagotribune.com", "sfchronicle.com", "seattletimes.com", "upi.com", "voanews.com", "rferl.org",
  // United Kingdom and Ireland
  "itv.com", "channel4.com", "inews.co.uk", "standard.co.uk", "theconversation.com", "irishtimes.com", "rte.ie",
  // International
  "theglobeandmail.com", "smh.com.au", "theage.com.au", "nzherald.co.nz", "rnz.co.nz", "channelnewsasia.com",
  "koreaherald.com", "yna.co.kr", "kyodonews.net", "nhk.or.jp", "dawn.com", "thedailystar.net", "kathmandupost.com",
  "gulfnews.com", "thenationalnews.com", "haaretz.com", "timesofisrael.com", "elpais.com", "ansa.it", "efe.com",
  "dpa-international.com", "nation.africa", "dailymaverick.co.za", "news24.com",
  // Technology
  "theverge.com", "wired.com", "arstechnica.com", "techcrunch.com", "engadget.com", "cnet.com", "zdnet.com",
  "technologyreview.com",
  // Science
  "nature.com", "science.org", "scientificamerican.com", "newscientist.com", "nationalgeographic.com", "space.com",
  // Defence and military
  "defensenews.com", "militarytimes.com", "taskandpurpose.com", "breakingdefense.com", "janes.com", "stripes.com",
  "navalnews.com", "airforcetimes.com", "armytimes.com", "navytimes.com",
  // Health
  "statnews.com", "kffhealthnews.org", "medpagetoday.com",
];

/**
 * Whether a page is on a listed news site (NEWS_DOMAINS) or a listed fact-checker's site or desk:
 * the sites whose copy of a post's text may be a numbered source. A host that only has "news" in
 * its name, an aggregator, a blog, an archive or a social platform is not one.
 */
export function onListedNewsOrFactChecker(rawUrl: unknown): boolean {
  if (onListedFactChecker(rawUrl)) return true;
  try {
    const host = new URL(String(rawUrl)).hostname.toLowerCase().replace(/^www\./, "");
    return NEWS_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`));
  } catch {
    return false;
  }
}

/** Whether a page is on a listed fact-checker's site or desk (FACT_CHECK_DOMAINS, FACT_CHECK_DESKS) */
export function onListedFactChecker(rawUrl: unknown): boolean {
  let host = "";
  let pathName = "";
  try {
    const u = new URL(String(rawUrl));
    host = u.hostname.toLowerCase().replace(/^www\./, "");
    pathName = u.pathname.toLowerCase();
  } catch {
    return false;
  }
  if (FACT_CHECK_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`))) return true;
  return FACT_CHECK_DESKS.some((desk) => {
    const slash = desk.indexOf("/");
    const deskHost = desk.slice(0, slash);
    const deskPath = desk.slice(slash);
    return (host === deskHost || host.endsWith(`.${deskHost}`)) && (pathName === deskPath || pathName.startsWith(`${deskPath}/`));
  });
}

export function classifySourceType(rawUrl: unknown, fromFactCheckApi: boolean = false): SourceType {
  if (fromFactCheckApi) return "fact-checker";
  let host = "";
  let pathName = "";
  try {
    const u = new URL(String(rawUrl));
    host = u.hostname.toLowerCase().replace(/^www\./, "");
    pathName = u.pathname.toLowerCase();
  } catch {
    return "other";
  }
  const onDomain = (list: string[]) => list.some((d) => host === d || host.endsWith(`.${d}`));

  // A post on a social platform is social media whoever wrote it, including a fact-checker
  if (onDomain(SOCIAL_MEDIA_DOMAINS)) return "social media";
  if (onDomain(NOT_FACT_CHECKERS)) return "other";
  const onDesk = FACT_CHECK_DESKS.some((desk) => {
    const slash = desk.indexOf("/");
    const deskHost = desk.slice(0, slash);
    const deskPath = desk.slice(slash);
    return (host === deskHost || host.endsWith(`.${deskHost}`)) && (pathName === deskPath || pathName.startsWith(`${deskPath}/`));
  });
  if (
    onDomain(FACT_CHECK_DOMAINS) ||
    onDesk ||
    /fact-?check/.test(host) ||
    /\/(fact-?check|fact-?checker|nm-fact-checker|webqoof)(\/|$)/.test(pathName)
  ) {
    return "fact-checker";
  }
  // Academic domains (.edu, .ac.in, .ac.uk) are not official: a university or a private
  // institute can hold one. They fall through to "other".
  if (/\.(gov|mil|int)(\.[a-z]{2})?$/.test(host) || /\.(gouv|govt|nic)\.[a-z]{2}$/.test(host) || onDomain(OFFICIAL_DOMAINS)) {
    return "official";
  }
  if (onDomain(NEWS_DOMAINS) || /(^|[.-])news([.-]|$)/.test(host)) return "news";
  return "other";
}

// Review, listing, booking and coupon sites: a business's reviews, a hotel's rates, a shop's
// codes. A place's name in a query brings them up, and they report nothing about an event.
const LISTING_SITE = "a review, listing, booking or coupon site";
// Real-estate listing sites: a home or flat for sale or rent; a place's name brings them up too
const REAL_ESTATE_SITE = "a real-estate listing site";

// Pages that are never kept as sources, whatever a search returns them for: a search
// provider's own write-ups (Tavily's knowledge pages), and company-profile directories, which
// list what a firm says of itself and report nothing, prediction markets, whose odds are bets
// on what may happen, not evidence of what did, and review, listing, booking and coupon sites
// (see LISTING_SITE), real-estate listing sites among them (see REAL_ESTATE_SITE).
const NOT_SOURCE_PAGES: Array<{ domain: string; path?: string; why: string }> = [
  { domain: "tavily.com", path: "/knowledge", why: "a search provider's own knowledge page" },
  ...[
    "tracxn.com", "rocketreach.co", "cbinsights.com", "crunchbase.com", "zoominfo.com", "pitchbook.com", "owler.com",
    "craft.co", "growjo.com", "dnb.com", "apollo.io", "leadiq.com", "signalhire.com", "contactout.com", "datanyze.com",
    "zaubacorp.com", "tofler.in", "thecompanycheck.com", "instafinancials.com", "privco.com",
    "golden.com", "6sense.com", "lusha.com", "theorg.com",
  ].map((domain) => ({ domain, why: "a company-profile directory" })),
  ...["polymarket.com", "kalshi.com", "manifold.markets"].map((domain) => ({ domain, why: "a prediction market" })),
  ...[
    "booking.com", "hotels.com", "agoda.com", "priceline.com", "orbitz.com", "travelocity.com", "vrbo.com",
    "yellowpages.com", "foursquare.com", "retailmenot.com", "slickdeals.net", "dealspotr.com", "knoji.com", "wethrift.com",
    "offers.com", "dealnews.com", "hotdeals.com",
  ].map((domain) => ({ domain, why: LISTING_SITE })),
  ...[
    "apartments.com", "zillow.com", "realtor.com", "realtor.ca", "trulia.com", "redfin.com", "redfin.ca", "homes.com",
    "rent.com", "zumper.com", "apartmentlist.com", "hotpads.com", "apartmentguide.com", "rentcafe.com", "loopnet.com",
    "movoto.com", "homesnap.com", "rightmove.co.uk", "zoopla.co.uk", "onthemarket.com", "realestate.com.au", "domain.com.au",
    "99acres.com", "magicbricks.com", "housing.com", "nobroker.in", "commonfloor.com", "makaan.com", "squareyards.com",
    "proptiger.com", "propertyfinder.ae", "bayut.com",
  ].map((domain) => ({ domain, why: REAL_ESTATE_SITE })),
];

// Those with a site in many countries (tripadvisor.co.uk, expedia.ca, groupon.de), by name
const LISTING_BRANDS = new Set(["yelp", "tripadvisor", "expedia", "groupon", "trivago", "kayak"]);
// A coupon site's address names what it sells
const COUPON_HOST = /coupon|promo-?codes?|voucher/;

/** Whether the host is one of LISTING_BRANDS under a country or generic ending, or a coupon site */
function onListingSite(host: string): boolean {
  const brand = host.match(/(?:^|\.)([a-z0-9-]+)\.(?:(?:co|com)\.[a-z]{2}|[a-z]{2,3})$/)?.[1];
  return (Boolean(brand) && LISTING_BRANDS.has(brand as string)) || COUPON_HOST.test(host);
}

/** Why a search result is never kept as a source (see NOT_SOURCE_PAGES), or null when it may be */
export function notASourceReason(rawUrl: unknown): string | null {
  let host = "";
  let pathName = "";
  try {
    const u = new URL(String(rawUrl));
    host = u.hostname.toLowerCase().replace(/^www\./, "");
    pathName = u.pathname.toLowerCase();
  } catch {
    return null;
  }
  const page = NOT_SOURCE_PAGES.find(
    (p) => (host === p.domain || host.endsWith(`.${p.domain}`)) && (!p.path || pathName === p.path || pathName.startsWith(`${p.path}/`))
  );
  if (page) return page.why;
  return onListingSite(host) ? LISTING_SITE : null;
}
