/* R83 G9: starting numbers for the strip-cost calculator. Crop spacing, plant prices, yields and crop-by-leaf come from
 * /gopher/cost-defaults.js so both calculators agree. Sources with quotes: ilr-ops evidence/R83/weeder-value/sources.md. */
window.StripDefaults = {
  common: {
    acres: 10, blockAge: 3, passes: 4, speed: 4, tool: 'blade', sides: '1', turnPct: 20, labour: 20, driver: 25, tractor: 32.23,
    handHours: 2.5, sprays: 0, sprayCost: 141, repairs: 20, repairCost: 15,
    saveHitsPct: 25, saveRepairsPct: 25, extraHandPct: 10
  },
  // Vines or trees killed an acre a year: about 0.5% of each crop's planting density.
  hits: { grapes: 10, apples: 10, cherries: 2 },
  // Where the speed slider stops, until the grower types their own tool's limit.
  tools: {
    blade: { label: 'Blade or hoe', limit: 6 },
    powered: { label: 'Powered tiller', limit: 3.5 }
  },
  sources: [
    { what: 'Vines your tool kills', text: '10 an acre a year, about 0.5% of a vineyard. French chambers of agriculture budget 50 replanted vines a hectare a year with cultivation and 25 with herbicide; the extra 25 a hectare is 10 an acre. No figure found for trees, so they start at the same share.', title: 'Chambres d\u2019agriculture (French)', url: 'https://opera-connaissances.chambres-agriculture.fr/doc_num.php?explnum_id=153493' },
    { what: 'Speed and damage', text: 'French wine institute trials found deep wounds on 2 to 10% of vines, depending on the tool, and more speed was the main cause of more wounds.', title: 'IFV, Itin\u00e9raires 21 (French)', url: 'https://www.vignevin.com/wp-content/uploads/2019/03/Itin21_AlternativDesherbageChim.pdf' },
    { what: 'Field wage', text: '$20 an hour, the median for fruit farm workers in the Thompson-Okanagan, before payroll costs.', title: 'Job Bank, Farm Worker, Fruit', url: 'https://www.jobbank.gc.ca/marketreport/wages-occupation/9292/geo29301' },
    { what: 'Driver, tractor, clean-up and spray', text: '$25 an hour for the driver, before payroll costs; $32.23 an hour in fuel and repairs for an 80 hp tractor; 2.5 hours an acre a year of hand weeding and trimming; one strip spray at $141 an acre (material, driver and tractor).', title: 'BC Ministry of Agriculture, vinifera planting budget, Okanagan (2023)', url: 'https://www2.gov.bc.ca/assets/gov/farming-natural-resources-and-industry/agriculture-and-seafood/business-and-market-development/agrifood-business-management/running-an-agrifood-or-farm-business/2023_financial_planning_for_establishing_vinifera_grape_planting_okanagan_region.pdf' },
    { what: 'Passes', text: '4, from a standard list of 4 to 5 under-vine cultivations a year (Germany).', title: 'Strub and others, OENO One (2021)', url: 'https://oeno-one.eu/article/view/4494' },
    { what: 'Blade or hoe speed', text: 'the slider stops at 6 km/h. Makers list 4 to 6 km/h (Boisselet Cutmatic), up to 8 (Braun LUV) and up to 10 (Clemens Radius SL); we start from the lowest.', title: 'Boisselet Cutmatic', url: 'https://www.boisselet.fr/en/produit/cutmatic-2/' },
    { what: 'Powered tiller speed', text: 'the slider stops at 3.5 km/h, the limit a dealer catalogue gives Clemens Radius tools with powered attachments.', title: 'BayWa vineyard catalogue 2024/25 (German)', url: 'https://commerce.baywa.com/binariesdownload/pdf/content/documents/baywa-commerce/downloadcenter/pflanzenbau/obst--und-weinbau-kompakt-2024/obst--und-weinbau-kompakt-2024/baywacms%3Adownloadpdf/BayWa_Obst_Weinbau_Kompakt_2024-25_Ansicht_Web.pdf' },
    { what: 'Spacing, plant prices and crop', text: 'the same public figures as the gopher calculator.', title: 'See that list', url: '/gopher/#cost' }
  ],
  placeholders: 'We found no published figure for how many stakes and drip lines an under-row tool breaks, what those repairs cost, today\u2019s driving speed, turning time or the age of your block. Those start at round numbers; put in your own.'
};
