// Donation destinations are site settings shared by all firmware guides.
export const tribute = Object.freeze({
  rub: "https://web.tribute.tg/d/WDb",
  eur: "https://web.tribute.tg/d/WhK",
});

// Tribute Goals track their own progress. This public link selects the model
// before the donor pays, so the shared-donation comment code isn't needed.
export const tributeGoals = Object.freeze({
  5: Object.freeze({href:"https://t.me/tribute/app?startapp=g7dA", netRub:750000}),
});
