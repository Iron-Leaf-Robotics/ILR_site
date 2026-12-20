/* R83 G8: calculator starting numbers. Every outside number is a PROPOSAL until Ryan opens its source;
 * the full list with quotes is ilr-ops evidence/R83/gopher-cost/sources.md (web.gopher_cost_sources).
 * plantValue is worked out on load as yield x price / plants an acre, the same sum the page shows. */
window.GopherCostDefaults = {
  defaultCrop: 'grapes',
  common: {
    acres: 10, bundle: 25, wage: 20,
    waterVisitsPerWeek: 1, waterWeeks: 12, waterMin: 2,
    killedMode: 'count', killedPct: 0.5, setBack: 50, setBackLossPct: 50,
    dripRepairs: 5, dripCost: 10, findHours: 20,
    scanPrice: 20, scansPerSeason: 3, saveLossPct: 20, saveTimePct: 30
  },
  crops: {
    grapes: {
      label: 'Grapes', plantWord: 'vines', plantOne: 'vine',
      yieldUnit: 'tons', priceUnit: 'ton', yieldPerAcre: 5, pricePerUnit: 3000,
      ramp: [0, 0, 0.2, 0.4, 1],
      values: { rowFt: 7, plantFt: 3, plantPrice: 7.25, stake: 0.48, tube: 0.18, shipShare: 0, plantMin: 4, killed: 100, firstCrop: 3, fullCrop: 5 }
    },
    apples: {
      label: 'Apples', plantWord: 'trees', plantOne: 'tree',
      yieldUnit: 'lb', priceUnit: 'lb', yieldPerAcre: 25600, pricePerUnit: 0.414,
      ramp: [0, 0, 0.4, 0.6, 0.77, 0.87, 0.95, 1],
      values: { rowFt: 10, plantFt: 2, plantPrice: 11, stake: 0, tube: 0, shipShare: 0, plantMin: 4.5, killed: 100, firstCrop: 3, fullCrop: 8 }
    },
    cherries: {
      label: 'Cherries', plantWord: 'trees', plantOne: 'tree',
      yieldUnit: 'lb', priceUnit: 'lb', yieldPerAcre: 10566, pricePerUnit: 1.66,
      ramp: null,
      values: { rowFt: 15, plantFt: 7, plantPrice: 14.33, stake: 0, tube: 0, shipShare: 0, plantMin: 4.5, killed: 20, firstCrop: 3, fullCrop: 8 }
    }
  },
  // Shown under the calculator. Placeholders (no published figure found) have no link.
  sources: [
    { what: 'Grapes', text: '7 ft rows, vines 3 ft apart; vine $7.25, bamboo stake $0.48, milk-carton guard $0.18; replanting about 4 minutes a vine; first crop in the third season (20% of full), 40% in the fourth, full crop of 5 tons an acre in the fifth; $3,000 a ton.', title: 'BC Ministry of Agriculture, vinifera planting budget, Okanagan (Aug 2023)', url: 'https://www2.gov.bc.ca/assets/gov/farming-natural-resources-and-industry/agriculture-and-seafood/business-and-market-development/agrifood-business-management/running-an-agrifood-or-farm-business/2023_financial_planning_for_establishing_vinifera_grape_planting_okanagan_region.pdf' },
    { what: 'Apple spacing', text: '10 ft rows, trees 2 ft apart.', title: 'Globalwise, B.C. Pome Fruit Opportunities Assessment for the BC Ministry (Oct 2023)', url: 'https://www2.gov.bc.ca/assets/gov/farming-natural-resources-and-industry/agriculture-and-seafood/programs/enhanced-replant-program/pome_fruit_globalwise_industry_market_assessment_final_report.pdf' },
    { what: 'Apple and cherry crop by season', text: 'apples and cherries take about eight seasons to full crop; apples give about 40% of full crop in the third season, then 60, 77, 87, 95 and 100%; apple yield 25,600 lb an acre (2021 average of the top five varieties).', title: 'BC Ministry, 2021 Tree Fruit Acreage and Maturity Report (updated Aug 2023)', url: 'https://www2.gov.bc.ca/assets/gov/farming-natural-resources-and-industry/agriculture-and-seafood/animal-and-crops/crop-production/2021_tree_fruit_acreage_and_maturity_report.pdf' },
    { what: 'Cherry spacing', text: '15 ft by 7 ft (415 trees an acre) sits inside the 340 to 450 trees an acre standard density of the 2026/27 replant program.', title: 'IAF BC, Enhanced Replant Program, Tree Fruit Stream Guide 2026/27', url: 'https://iafbc.ca/wp-content/uploads/2026/09/ERP_Stream1-_TreeFruitReplantGuide2026-27-1.pdf' },
    { what: 'Apple and cherry prices', text: '$0.41 a lb for apples and $1.66 a lb for sweet cherries (BC farm-gate value divided by marketed production, 2025); cherry yield 10,566 lb an acre (BC average, 2025).', title: 'Statistics Canada, Table 32-10-0364-01', url: 'https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=3210036401' },
    { what: 'Tree prices', text: 'no current Canadian price found. Apple US$11 a tree including planting (2024) and sweet cherry US$14.33 (2021-22), from Washington State University cost studies; use your nursery invoice.', title: 'WSU TB107E (apples)', url: 'https://wpcdn.web.wsu.edu/cahnrs/uploads/sites/5/TB107E_2024-Gala-Enterprise-Budget.pdf' },
    { what: 'Tree planting time', text: '4.5 minutes a tree, from an older BC cherry budget (2001).', title: 'BC Ministry, Late Season Cherries enterprise budget (2001, archived)', url: 'https://bac-lac.wayback.archive-it.org/web/20061229042525/http:/www.agf.gov.bc.ca/busmgmt/budgets/budget_pdf/tree_fruits/cherries_summer_2001.pdf' },
    { what: 'Crew wage', text: '$20 an hour, the median for fruit farm workers in the Thompson-Okanagan (BC minimum wage is $18.25 from June 1, 2026).', title: 'Job Bank, Farm Worker, Fruit, Thompson-Okanagan', url: 'https://www.jobbank.gc.ca/marketreport/wages-occupation/9292/geo29301' },
    { what: 'Bundle size', text: '25, a grapevine nursery\u2019s minimum order (US); no figure found for trees.', title: 'Wiemer nursery, How to order', url: 'http://www.wiemer.com/nursery/order' },
    { what: 'Placeholders', text: 'no published figure found for hand watering, shipping and royalty per plant, tree stakes and guards, drip repair cost, hours spent finding mounds, or how many plants gophers kill or set back in BC. These start at round numbers; put in your own.', title: 'No source', url: '' },
    { what: 'Scanning', text: 'Iron Leaf Robotics charges $20 an acre per scan. The two savings sliders are your own estimate, not a measured result.', title: 'Iron Leaf Robotics', url: '' }
  ]
};
