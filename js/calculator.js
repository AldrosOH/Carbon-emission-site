/**
 * EcoTrace — Carbon Calculator Module
 * Calculates annual CO₂ emissions from user habits.
 * All emissions factors based on published IPCC and UK Gov data.
 */

'use strict';

const Calculator = (() => {

  // === EMISSION FACTORS (kg CO₂ per unit) ===
  const EF = {
    transport: {
      car:        0.21,    // kg CO₂ per km (avg petrol car)
      bus:        0.089,   // kg CO₂ per km
      metro:      0.041,   // kg CO₂ per km
      bike:       0,       // zero emissions
      walk:       0,
      motorbike:  0.103,   // kg CO₂ per km
    },
    flight: {
      short:  255,   // kg CO₂ per round trip (< 3h)
      long:   1620,  // kg CO₂ per round trip (> 3h)
      both:   937,   // average
    },
    electricity: {
      grid:   0.82,   // kg CO₂ per kWh (India coal grid)
      mixed:  0.71,   // kg CO₂ per kWh (Indian mixed grid)
      solar:  0.04,   // residual lifecycle emissions
    },
    lpg: 2.98,          // kg CO₂ per kg LPG → ~1 cylinder = 14.2kg
    lpgCylinderKg: 14.2,

    food: {
      vegan:       600,
      vegetarian:  1000,
      pescatarian: 1300,
      mixed:       1500,
      'heavy-meat': 2500,
    },
    localFood: {
      mostly:    -100,  // discount for local sourcing
      sometimes: 0,
      rarely:    150,
    },
    foodWaste: {
      none:     -50,
      moderate: 0,
      high:     200,
    },

    clothes: {
      weekly:    1000,
      monthly:   400,
      quarterly: 120,
      rarely:    40,
    },
    electronics:   200,   // kg CO₂ per device per year (amortised)
    onlineShopping: 3.5,  // kg CO₂ per delivery

    recycling: {
      always:    -120,
      sometimes: 0,
      never:     180,
    },

    shower: {
      short:  50,
      medium: 150,
      long:   350,
    },
    streaming: 0.036,     // kg CO₂ per hour (device + data center)

    ecoActions: {
      solar:   -400,
      ev:      -600,
      compost: -80,
      garden:  -40,
    },

    homeMultiplier: {
      apartment: 1.0,
      house:     1.2,
      villa:     1.6,
    },
  };

  /**
   * Calculate total annual CO₂ emissions in kg.
   * @param {Object} data - User form data
   * @returns {Object} breakdown + total
   */
  const calculate = (data) => {
    const results = {};

    // ---- TRANSPORT ----
    const kmPerYear = (data.kmPerWeek || 0) * 52;
    const transportKm = kmPerYear * (EF.transport[data.transportMode] || 0);
    const flightCo2 = (data.flightsPerYear || 0) * (EF.flight[data.flightType] || EF.flight.short);
    results.transport = Math.round(transportKm + flightCo2);

    // ---- ENERGY ----
    const energySrc = data.energySource || 'mixed';
    const electricityMonthly = (data.electricityKwh || 0) * (EF.electricity[energySrc] || EF.electricity.mixed);
    const electricityAnnual = electricityMonthly * 12;
    const lpgAnnual = (data.lpgCylinders || 0) * EF.lpgCylinderKg * EF.lpg * 12;
    const homeM = EF.homeMultiplier[data.homeType] || 1.0;
    results.energy = Math.round((electricityAnnual + lpgAnnual) * homeM);

    // ---- FOOD ----
    const baseFood = EF.food[data.diet] || EF.food.mixed;
    const localAdj = EF.localFood[data.localFood] || 0;
    const wasteAdj = EF.foodWaste[data.foodWaste] || 0;
    results.food = Math.round(Math.max(0, baseFood + localAdj + wasteAdj));

    // ---- SHOPPING ----
    const clothesKg = EF.clothes[data.clothesShopping] || EF.clothes.monthly;
    const electronicsKg = (data.electronicsPerYear || 0) * EF.electronics;
    const deliveriesKg = (data.onlineShopping || 0) * 12 * EF.onlineShopping;
    const recyclingAdj = EF.recycling[data.recycling] || 0;
    results.shopping = Math.round(Math.max(0, clothesKg + electronicsKg + deliveriesKg + recyclingAdj));

    // ---- WATER & MISC ----
    const showerKg = EF.shower[data.shower] || EF.shower.medium;
    const streamingKg = (data.screenTime || 0) * 365 * EF.streaming;
    results.water = Math.round(showerKg + streamingKg);

    // ---- ECO ACTIONS (reductions) ----
    let ecoReduction = 0;
    (data.ecoActions || []).forEach(action => {
      ecoReduction += EF.ecoActions[action] || 0;
    });

    // ---- TOTAL ----
    const subtotal = results.transport + results.energy + results.food + results.shopping + results.water;
    results.total = Math.round(Math.max(0, subtotal + ecoReduction));
    results.ecoReduction = Math.round(Math.abs(ecoReduction));

    // ---- ECO SCORE ----
    // Scale: 0 kg = 100, 10,000 kg = 0. Clamped.
    // World avg ~4700 kg = score ~53
    const rawScore = Math.max(0, 100 - (results.total / 100));
    results.ecoScore = Math.min(100, Math.round(rawScore));

    return results;
  };

  /**
   * Get tree growth stage from eco score.
   */
  const getTreeStage = (score) => {
    if (score <= 20) return { stage: 'seedling', label: '🌱 Seedling',     index: 0, progress: score / 20 };
    if (score <= 40) return { stage: 'sprout',   label: '🌿 Sprout',       index: 1, progress: (score - 20) / 20 };
    if (score <= 60) return { stage: 'sapling',  label: '🌳 Young Tree',   index: 2, progress: (score - 40) / 20 };
    if (score <= 80) return { stage: 'mature',   label: '🌲 Mature Tree',  index: 3, progress: (score - 60) / 20 };
    return             { stage: 'ancient',  label: '✨ Ancient Oak', index: 4, progress: (score - 80) / 20 };
  };

  /**
   * Get score grade label.
   */
  const getScoreGrade = (score) => {
    if (score >= 85) return { grade: 'Eco Champion 🏆', color: '#00e676' };
    if (score >= 70) return { grade: 'Green Hero 🌿',    color: '#69ff47' };
    if (score >= 55) return { grade: 'Eco Aware 🌱',    color: '#1de9b6' };
    if (score >= 40) return { grade: 'Learning 📚',      color: '#40c4ff' };
    if (score >= 25) return { grade: 'High Impact ⚠️',  color: '#ffab40' };
    return                  { grade: 'Critical 🔴',      color: '#ff5252' };
  };

  /**
   * Generate personalized tips based on breakdown.
   */
  const getTips = (results, data) => {
    const tips = [];

    if (results.transport > 1500) {
      tips.push({
        category: 'Transport',
        icon: '🚌',
        title: 'Switch to Public Transport',
        body: 'Your transport emissions are high. Replacing 50% of car trips with bus or metro can save up to 800 kg CO₂/year.',
        impact: `Save ~${Math.round(results.transport * 0.35)} kg CO₂/year`,
      });
    }

    if (data.transportMode === 'car' && !data.ecoActions?.includes('ev')) {
      tips.push({
        category: 'Transport',
        icon: '⚡',
        title: 'Consider an Electric Vehicle',
        body: 'Switching from a petrol car to an EV can reduce your driving emissions by up to 70%, especially on India\'s improving grid.',
        impact: 'Save ~600 kg CO₂/year',
      });
    }

    if (results.energy > 800) {
      tips.push({
        category: 'Energy',
        icon: '☀️',
        title: 'Install Solar Panels',
        body: 'Your energy consumption is significant. Solar panels can cut your electricity emissions by up to 90% and often pay back in 5-7 years.',
        impact: `Save ~${Math.round(results.energy * 0.6)} kg CO₂/year`,
      });
    }

    if (data.diet === 'heavy-meat' || data.diet === 'mixed') {
      tips.push({
        category: 'Food',
        icon: '🥗',
        title: 'Try Meat-Free Mondays',
        body: 'Even one meat-free day per week can save 400+ kg CO₂/year. Plant-based meals are not only eco-friendly but often healthier!',
        impact: 'Save ~400–800 kg CO₂/year',
      });
    }

    if (data.clothesShopping === 'weekly' || data.clothesShopping === 'monthly') {
      tips.push({
        category: 'Shopping',
        icon: '♻️',
        title: 'Buy Second-Hand or Swap',
        body: 'Fast fashion is one of the largest polluters. Thrift shopping or clothing swaps dramatically reduce textile waste and emissions.',
        impact: 'Save ~200–600 kg CO₂/year',
      });
    }

    if (data.shower === 'long') {
      tips.push({
        category: 'Water',
        icon: '🚿',
        title: 'Shorter Showers',
        body: 'Cutting your shower from 15+ minutes to under 7 minutes saves both water and the energy used to heat it.',
        impact: 'Save ~150 kg CO₂/year',
      });
    }

    if (!data.ecoActions?.includes('compost')) {
      tips.push({
        category: 'Food',
        icon: '🌱',
        title: 'Start Composting',
        body: 'Composting food waste prevents methane from landfills and creates rich soil. It\'s easy to start with a small bin!',
        impact: 'Save ~80 kg CO₂/year',
      });
    }

    if (data.recycling === 'never' || data.recycling === 'sometimes') {
      tips.push({
        category: 'Lifestyle',
        icon: '🗑️',
        title: 'Recycle Consistently',
        body: 'Proper recycling of paper, plastic, glass and metal reduces emissions from waste processing by up to 50%.',
        impact: 'Save ~100–180 kg CO₂/year',
      });
    }

    // Add generic tips if we have few specific ones
    const allTips = [
      {
        category: 'Energy',
        icon: '💡',
        title: 'Switch to LED Lighting',
        body: 'LED bulbs use 75% less energy than incandescents and last 25x longer. Replacing all bulbs in a home saves ~100 kg CO₂/year.',
        impact: 'Save ~100 kg CO₂/year',
      },
      {
        category: 'Transport',
        icon: '🚲',
        title: 'Bike for Short Trips',
        body: 'Biking trips under 5 km instead of driving saves about 1 kg CO₂ per trip — and it\'s great for your health!',
        impact: 'Save ~50–300 kg CO₂/year',
      },
      {
        category: 'Shopping',
        icon: '🛒',
        title: 'Buy Local & Seasonal',
        body: 'Locally grown, seasonal food travels shorter distances, reducing transport emissions. Visit your local farmer\'s market!',
        impact: 'Save ~50–150 kg CO₂/year',
      },
    ];

    const combined = [...tips, ...allTips].slice(0, 9);
    return combined;
  };

  return { calculate, getTreeStage, getScoreGrade, getTips };
})();
