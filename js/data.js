const PRODUCTS = ["Strategy Session", "Coaching Program", "Masterclass", "Done-For-You", "Membership"];
const SOURCES = ["Meta Ads", "Organic", "Referral", "Direct", "Webinar"];
const PLATFORMS = ["Stripe", "GoHighLevel", "Meta Ads"];
const PAY_STATUSES = ["Paid", "Pending", "Refunded", "Partial", "Failed"];
const FIRST = ["Ava", "Liam", "Noah", "Mia", "Owen", "Zoe", "Kai", "Luna", "Eli", "Nora", "Jude", "Ivy", "Theo", "Ruby", "Leo", "Chloe", "Miles", "Hazel", "Finn", "Clara"];
const LAST = ["Chen", "Brooks", "Patel", "Reyes", "Walsh", "Nguyen", "Sato", "Khan", "Diaz", "Frost", "Adler", "Quinn", "Vega", "Park", "Shah", "Cole", "Berg", "Lane", "Cruz", "Hart"];
const PIPELINE = ["New", "Qualified", "Booked", "Won", "Nurture"];
const APPT_TYPES = ["Discovery", "Strategy", "Onboarding", "Follow-up", "Review"];
const APPT_STATUSES = ["Booked", "Show", "No-show", "Completed", "Canceled"];
const REC_TYPES = ["Discovery", "Follow-up", "Onboarding", "Support"];

function seeded(seed) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function pick(rng, list) {
  return list[Math.floor(rng() * list.length)];
}

function money(rng, min, max) {
  return Math.round((min + rng() * (max - min)) * 100) / 100;
}

function pad(n) {
  return String(n).padStart(2, "0");
}

function isoDaysAgo(days, rng = Math.random) {
  const d = new Date();
  d.setHours(9, 0, 0, 0);
  d.setDate(d.getDate() - days);
  d.setHours(8 + Math.floor(rng() * 10), Math.floor(rng() * 60), 0, 0);
  return d.toISOString();
}

function formatMoney(n) {
  const abs = Math.abs(n);
  const formatted = abs.toLocaleString("en-US", { style: "currency", currency: "USD" });
  return n < 0 ? `-${formatted}` : formatted;
}

function formatDate(iso) {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function formatTime(iso) {
  return new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

function slugName(first, last, i) {
  return `${first}.${last}${i}`.toLowerCase().replace(/[^a-z0-9.]/g, "");
}

function generateDataset(seed = 42) {
  const rng = seeded(seed);
  const rawPeople = [];

  for (let i = 0; i < 92; i += 1) {
    const first = pick(rng, FIRST);
    const last = pick(rng, LAST);
    const key = slugName(first, last, i);
    rawPeople.push({
      id: `c_${pad(i + 1)}`,
      name: `${first} ${last}`,
      phone: `(${200 + Math.floor(rng() * 700)}) ${200 + Math.floor(rng() * 700)}-${1000 + Math.floor(rng() * 8000)}`,
      matchKey: key,
      source: pick(rng, SOURCES),
      platform: pick(rng, ["Stripe", "GoHighLevel"]),
      createdAt: isoDaysAgo(Math.floor(rng() * 140), rng),
      status: pick(rng, ["Active", "Nurture", "Won", "Churned"]),
    });
  }

  // Duplicate a subset by the same match key to simulate cross-source records.
  const extras = rawPeople.slice(0, 18).map((person, i) => ({
    ...person,
    id: `c_dup_${pad(i + 1)}`,
    platform: person.platform === "Stripe" ? "GoHighLevel" : "Stripe",
    source: pick(rng, SOURCES),
  }));

  const merged = new Map();
  [...rawPeople, ...extras].forEach((person) => {
    const current = merged.get(person.matchKey);
    if (!current) {
      merged.set(person.matchKey, {
        ...person,
        platforms: [person.platform],
        sources: [person.source],
      });
      return;
    }
    current.platforms = Array.from(new Set([...current.platforms, person.platform]));
    current.sources = Array.from(new Set([...current.sources, person.source]));
    current.createdAt = new Date(current.createdAt) < new Date(person.createdAt)
      ? current.createdAt
      : person.createdAt;
  });

  const customers = Array.from(merged.values()).map((person, i) => ({
    ...person,
    id: `cust_${pad(i + 1)}`,
  }));

  const transactions = [];
  for (let i = 0; i < 268; i += 1) {
    const customer = customers[Math.floor(rng() * customers.length)];
    const product = pick(rng, PRODUCTS);
    const status = rng() > 0.86 ? pick(rng, ["Refunded", "Partial", "Failed", "Pending"]) : "Paid";
    const amount = product === "Membership"
      ? money(rng, 49, 199)
      : product === "Strategy Session"
        ? money(rng, 97, 297)
        : product === "Masterclass"
          ? money(rng, 27, 97)
          : product === "Coaching Program"
            ? money(rng, 1500, 4500)
            : money(rng, 2500, 9800);
    const fees = status === "Failed" ? 0 : Math.round(amount * (0.029 + rng() * 0.01) * 100) / 100;
    const refund = status === "Refunded" ? amount : status === "Partial" ? Math.round(amount * 0.4 * 100) / 100 : 0;
    transactions.push({
      id: `txn_${10001 + i}`,
      date: isoDaysAgo(Math.floor(rng() * rng() * 110), rng),
      customerId: customer.id,
      customerName: customer.name,
      product,
      amount,
      fees,
      refund,
      net: Math.round((amount - fees - refund) * 100) / 100,
      status,
      platform: rng() > 0.22 ? "Stripe" : "GoHighLevel",
      source: customer.source,
    });
  }

  transactions.sort((a, b) => new Date(b.date) - new Date(a.date));

  const leads = customers.map((customer, i) => ({
    id: `lead_${pad(i + 1)}`,
    customerId: customer.id,
    name: customer.name,
    source: customer.source,
    platform: "GoHighLevel",
    stage: pick(rng, PIPELINE),
    score: 40 + Math.floor(rng() * 60),
    createdAt: customer.createdAt,
    owner: pick(rng, ["Jordan Hale", "Sam Ortiz", "Riley Cho", "Casey Moon"]),
  }));

  const appointments = [];
  for (let i = 0; i < 64; i += 1) {
    const customer = customers[Math.floor(rng() * customers.length)];
    appointments.push({
      id: `apt_${pad(i + 1)}`,
      customerId: customer.id,
      name: customer.name,
      type: pick(rng, APPT_TYPES),
      status: pick(rng, APPT_STATUSES),
      platform: "GoHighLevel",
      source: customer.source,
      startsAt: isoDaysAgo(Math.floor(rng() * 45) - 8, rng),
      calendar: pick(rng, ["Closer A", "Closer B", "Setter Desk"]),
    });
  }
  appointments.sort((a, b) => new Date(b.startsAt) - new Date(a.startsAt));

  const ads = [];
  for (let i = 0; i < 90; i += 1) {
    const spend = money(rng, 80, 640);
    ads.push({
      id: `ad_${pad(i + 1)}`,
      date: isoDaysAgo(i, rng),
      campaign: pick(rng, ["Prospecting — VSL", "Retarget — Webinar", "Lookalike — Offer", "Traffic — Lead Magnet"]),
      platform: "Meta Ads",
      source: "Meta Ads",
      spend,
      clicks: 40 + Math.floor(rng() * 420),
      leads: 2 + Math.floor(rng() * 18),
      revenue: money(rng, 0, spend * 6),
    });
  }

  const recordings = [];
  for (let i = 0; i < 36; i += 1) {
    const customer = customers[Math.floor(rng() * customers.length)];
    const mins = 8 + Math.floor(rng() * 42);
    recordings.push({
      id: `rec_${pad(i + 1)}`,
      customerId: customer.id,
      name: customer.name,
      type: pick(rng, REC_TYPES),
      outcome: pick(rng, ["Booked", "Won", "Follow-up", "No-show"]),
      platform: "GoHighLevel",
      source: customer.source,
      date: isoDaysAgo(Math.floor(rng() * 40), rng),
      duration: `${mins}m ${pad(Math.floor(rng() * 60))}s`,
    });
  }
  recordings.sort((a, b) => new Date(b.date) - new Date(a.date));

  const ltv = {};
  transactions.forEach((txn) => {
    if (!ltv[txn.customerId]) ltv[txn.customerId] = { revenue: 0, orders: 0, last: txn.date };
    if (txn.status !== "Failed") {
      ltv[txn.customerId].revenue += txn.net;
      ltv[txn.customerId].orders += 1;
    }
    if (new Date(txn.date) > new Date(ltv[txn.customerId].last)) {
      ltv[txn.customerId].last = txn.date;
    }
  });

  customers.forEach((customer) => {
    const stats = ltv[customer.id] || { revenue: 0, orders: 0, last: customer.createdAt };
    customer.ltv = Math.round(stats.revenue * 100) / 100;
    customer.orders = stats.orders;
    customer.lastActivity = stats.last;
  });

  return {
    generatedAt: new Date().toISOString(),
    seed,
    customers,
    transactions,
    leads,
    appointments,
    ads,
    recordings,
  };
}

window.DemoDB = {
  PRODUCTS,
  SOURCES,
  PLATFORMS,
  PAY_STATUSES,
  PIPELINE,
  generateDataset,
  formatMoney,
  formatDate,
  formatTime,
};
