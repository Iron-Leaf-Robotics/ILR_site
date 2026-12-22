/* R83 G8: calculator starting numbers. Every outside number is a PROPOSAL until Ryan opens its source;
 * the full list with quotes is ilr-ops evidence/R83/gopher-cost/sources.md (web.gopher_cost_sources).
 * v2 2026-12-20 (Fable review): yield and price are inputs; tree prices in C$ (Bank of Canada 1.4426, 2026-12-18);
 * no planting minutes on trees (the price includes planting); hand watering starts at 0; finding and trapping split. */
window.GopherCostDefaults = {
  defaultCrop: 'grapes',
  // Kept when the grower switches crop.
  common: {
    acres: 10, blockAge: 3, wage: 20,
    waterVisitsPerWeek: 0, waterWeeks: 12, waterMin: 2,
    killedMode: 'count', killedPct: 0.5, setBack: 50, setBackLossPct: 50,
    dripRepairs: 5, dripCost: 10, findHours: 10, trapHours: 10,
    scanPrice: 20, scansPerSeason: 3, saveLossPct: 20, saveTimePct: 30
  },
  crops: {
    grapes: {
      label: 'Grapes', plantWord: 'vines', plantOne: 'vine', yieldUnit: 'tons', priceUnit: 'ton',
      ramp: [0, 0, 0.2, 0.4, 1],
      values: { rowFt: 7, plantFt: 3, plantPrice: 7.25, bundle: 25, stake: 0.48, tube: 0.18, shipShare: 0, plantMin: 4, killed: 100, firstCrop: 3, fullCrop: 5, yieldPerAcre: 5, pricePerUnit: 3000 }
    },
    apples: {
      label: 'Apples', plantWord: 'trees', plantOne: 'tree', yieldUnit: 'lb', priceUnit: 'lb',
      ramp: [0, 0, 0.4, 0.6, 0.77, 0.87, 0.95, 1],
      values: { rowFt: 10, plantFt: 2, plantPrice: 15.87, bundle: 1, stake: 0, tube: 0, shipShare: 0, plantMin: 0, killed: 100, firstCrop: 3, fullCrop: 8, yieldPerAcre: 25600, pricePerUnit: 0.414 }
    },
    cherries: {
      label: 'Cherries', plantWord: 'trees', plantOne: 'tree', yieldUnit: 'lb', priceUnit: 'lb',
      ramp: null,
      values: { rowFt: 15, plantFt: 7, plantPrice: 20.67, bundle: 1, stake: 0, tube: 0, shipShare: 0, plantMin: 0, killed: 20, firstCrop: 3, fullCrop: 8, yieldPerAcre: 10566, pricePerUnit: 1.66 }
    }
  },
  // Shown, folded, under the calculator.
  sources: [
    { what: 'Grapes', text: '7 ft rows, vines 3 ft apart; vine $7.25, bamboo stake $0.48, milk-carton guard $0.18; about 4 minutes to replant a vine; first crop in the third leaf (20% of full), 40% in the fourth, full crop of 5 tons an acre in the fifth; $3,000 a ton.', title: 'BC Ministry of Agriculture, vinifera planting budget, Okanagan (2023)', url: 'https://www2.gov.bc.ca/assets/gov/farming-natural-resources-and-industry/agriculture-and-seafood/business-and-market-development/agrifood-business-management/running-an-agrifood-or-farm-business/2023_financial_planning_for_establishing_vinifera_grape_planting_okanagan_region.pdf' },
    { what: 'Apple spacing', text: '10 ft rows, trees 2 ft apart.', title: 'B.C. Pome Fruit Opportunities Assessment (2023)', url: 'https://www2.gov.bc.ca/assets/gov/farming-natural-resources-and-industry/agriculture-and-seafood/programs/enhanced-replant-program/pome_fruit_globalwise_industry_market_assessment_final_report.pdf' },
    { what: 'Apple and cherry crop by leaf', text: 'about eight leaves to full crop; apples give about 40% of full crop in the third leaf, then 60, 77, 87, 95 and 100%. Apple yield 25,600 lb an acre is the 2021 BC average of the top five varieties across all plantings, so a high-density block will be higher.', title: 'BC Ministry, 2021 Tree Fruit Acreage and Maturity Report', url: 'https://www2.gov.bc.ca/assets/gov/farming-natural-resources-and-industry/agriculture-and-seafood/animal-and-crops/crop-production/2021_tree_fruit_acreage_and_maturity_report.pdf' },
    { what: 'Cherry spacing', text: '15 ft by 7 ft (415 trees an acre), inside the 340 to 450 trees an acre standard density of the 2026/27 replant program.', title: 'IAF BC, Enhanced Replant Program guide 2026/27', url: 'https://iafbc.ca/wp-content/uploads/2026/09/ERP_Stream1-_TreeFruitReplantGuide2026-27-1.pdf' },
    { what: 'Apple and cherry prices', text: '$0.414 a lb for apples and $1.66 a lb for sweet cherries (BC farm-gate value over marketed production, 2025); cherry yield 10,566 lb an acre (BC average, 2025).', title: 'Statistics Canada, Table 32-10-0364-01', url: 'https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=3210036401' },
    { what: 'Tree prices', text: 'no current Canadian price found. Apple US$11 a tree including planting (2024) and sweet cherry US$14.33 (2021-22), from Washington State University cost studies, converted at the Bank of Canada rate of 1.4426 (Dec 18, 2026): $15.87 and $20.67. Planting time is set to 0 for trees because these prices include planting. Use your nursery invoice.', title: 'WSU apple budget TB107E', url: 'https://wpcdn.web.wsu.edu/cahnrs/uploads/sites/5/TB107E_2024-Gala-Enterprise-Budget.pdf' },
    { what: 'Crew wage', text: '$20 an hour, the median for fruit farm workers in the Thompson-Okanagan (BC minimum wage is $18.25 from June 1, 2026).', title: 'Job Bank, Farm Worker, Fruit, Thompson-Okanagan', url: 'https://www.jobbank.gc.ca/marketreport/wages-occupation/9292/geo29301' },
    { what: 'Bundle size', text: '25 for vines, a grapevine nursery\u2019s minimum order (US). Trees start at 1.', title: 'Wiemer nursery, How to order', url: 'http://www.wiemer.com/nursery/order' },
    { what: 'Scan price', text: 'our planned price for 2027 is $20 an acre per scan. Field demos are free.', title: '', url: '' }
  ],
  placeholders: 'We found no published figure for the block\u2019s age, hand watering, shipping and royalty per plant, tree stakes and guards, drip repairs, hours spent finding mounds or trapping, or how many plants gophers kill or set back in BC. Those start at round numbers; put in your own.'
};
