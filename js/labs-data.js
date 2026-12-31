"use strict";

/* ==========================================================================
   STE-Lab — Données des Travaux pratiques guidés (Cahier 2/5 — #2)
   Décrits en données déclaratives indépendantes de la position des cases.
   La validation topologique est effectuée par js/labs.js.
   ========================================================================== */

window.STE_LABS = [
  {
    id: "ohm",
    shortTitle: "1. Loi d’Ohm",
    title: "TP 1 — Vérifier la loi d’Ohm",
    objective: "Vérifier que la tension aux bornes d’une résistance est proportionnelle à l’intensité qui la traverse (U = R × I).",
    materials: [
      "1 résistance (ex. 1 kΩ)",
      "Alimentation DC",
      "Multimètre (V DC)",
      "Cordons rouge et noir"
    ],
    steps: [
      {
        id: "ohm_1",
        text: "Placer une résistance sur la platine (ex. 1 kΩ).",
        hint: "Choisissez une résistance dans « Résistances 2 W » puis cliquez sur deux cases voisines de la platine.",
        rule: { type: "has_module", moduleType: "resistor" }
      },
      {
        id: "ohm_2",
        text: "Relier la résistance en boucle fermée entre +V et GND.",
        hint: "Branchez un cordon rouge de +V vers un bloc de la résistance et un cordon noir de l’autre bloc vers GND.",
        rule: { type: "module_in_psu_loop", moduleType: "resistor" }
      },
      {
        id: "ohm_3",
        text: "Allumer l’alimentation en mode DC à au moins 3 V (ex. 6 V).",
        hint: "Activez le bouton ON sur l’alimentation, sélectionnez DC et réglez le curseur de tension.",
        rule: { type: "psu_dc_min", minV: 3 }
      },
      {
        id: "ohm_4",
        text: "Mesurer la tension aux bornes de la résistance avec le multimètre en V DC.",
        hint: "Reliez V/Ω/mA et COM de part et d’autre de la résistance, puis vérifiez que le multimètre est sur V DC.",
        rule: { type: "dmm_across_module", moduleType: "resistor", modes: ["VDC"] }
      },
      {
        id: "ohm_5",
        text: "Faire varier la tension d’alimentation d’au moins 2 V et vérifier que le rapport U / I reste égal à R.",
        hint: "Déplacez le curseur de tension (par exemple de 6 V à 9 V ou 10 V) tout en gardant la même résistance.",
        rule: { type: "ohm_voltage_varied", minDeltaV: 2 }
      }
    ],
    conclusion: "Pour une résistance fixe, la tension U et l’intensité I sont proportionnelles : U = R × I. Lorsque vous changez la tension d’alimentation, l’intensité change dans le même rapport et U / I reste égal à la valeur de la résistance."
  },
  {
    id: "divider",
    shortTitle: "2. Pont diviseur",
    title: "TP 2 — Pont diviseur de tension",
    objective: "Associer deux résistances en série et vérifier le partage de la tension : U₂ = U × R₂ / (R₁ + R₂).",
    materials: [
      "2 résistances (ex. 1 kΩ et 1 kΩ)",
      "Alimentation DC (9 V)",
      "Multimètre (V DC)",
      "Cordons rouge et noir"
    ],
    steps: [
      {
        id: "div_1",
        text: "Placer deux résistances en série n’importe où sur la platine.",
        hint: "Les deux résistances doivent partager un seul bloc intermédiaire (point milieu) sans autre dérivation.",
        rule: { type: "series_two_resistors" }
      },
      {
        id: "div_2",
        text: "Relier les deux extrémités du pont à +V et GND et allumer l’alimentation (DC).",
        hint: "Branchez +V sur l’extrémité libre de R₁ et GND sur l’extrémité libre de R₂, puis passez l’alimentation sur ON en DC.",
        rule: { type: "series_divider_powered" }
      },
      {
        id: "div_3",
        text: "Mesurer la tension aux bornes d’une des deux résistances (mode V DC).",
        hint: "Branchez V/Ω/mA sur le point milieu entre R₁ et R₂ et COM sur GND (ou V/Ω/mA sur +V et COM sur le point milieu).",
        rule: { type: "dmm_across_series_branch", modes: ["VDC"] }
      },
      {
        id: "div_4",
        text: "Régler l’alimentation à 9 V (±0,4 V) avec deux résistances égales pour obtenir 4,5 V sur chacune.",
        hint: "Utilisez par exemple deux résistances de 1 kΩ et ajustez la tension à 9,0 V : le multimètre doit lire environ 4,50 V.",
        rule: { type: "divider_equal_target", targetV: 9, tolV: 0.4 }
      }
    ],
    conclusion: "Dans un pont diviseur à vide, la tension totale se répartit proportionnellement aux valeurs des résistances : U₂ = U × R₂ / (R₁ + R₂). Avec deux résistances égales sous 9 V, chacune reçoit 4,5 V."
  },
  {
    id: "rc",
    shortTitle: "3. Condensateur",
    title: "TP 3 — Charge et décharge d’un condensateur",
    objective: "Observer l’évolution exponentielle de la tension aux bornes d’un condensateur en série avec une résistance (τ = R × C).",
    materials: [
      "1 résistance (ex. 1 kΩ)",
      "1 condensateur (1 µF, 10 µF ou 470 µF)",
      "Alimentation DC ou GBF (Carré)",
      "Oscilloscope (CH1 / CH2)"
    ],
    steps: [
      {
        id: "rc_1",
        text: "Placer une résistance sur la platine.",
        hint: "La résistance limite le courant et fixe la constante de temps τ = R × C.",
        rule: { type: "has_module", moduleType: "resistor" }
      },
      {
        id: "rc_2",
        text: "Placer un condensateur (1 µF, 10 µF ou 470 µF) sur la platine.",
        hint: "Si vous utilisez le 470 µF polarisé, placez sa borne + du côté de +V.",
        rule: { type: "has_any_capacitor" }
      },
      {
        id: "rc_3",
        text: "Câbler la résistance et le condensateur en série entre +V et GND (alimentation ON).",
        hint: "Faites une boucle unique : +V → résistance → point milieu → condensateur → GND.",
        rule: { type: "rc_series_powered" }
      },
      {
        id: "rc_4",
        text: "Brancher l’oscilloscope aux bornes du condensateur (CH1 ou CH2 + GND).",
        hint: "Reliez CH1 ou CH2 sur le point milieu entre R et C, et la masse GND de l’oscilloscope au GND du circuit.",
        rule: { type: "scope_on_capacitor" }
      },
      {
        id: "rc_5",
        text: "Passer l’alimentation en signal Carré (ou alterner OFF / ON) pour observer charge et décharge.",
        hint: "Cliquez sur « Carré » sur l’alimentation puis consultez l’oscilloscope (onglet Instruments sur mobile).",
        rule: { type: "rc_charge_discharge_mode" }
      }
    ],
    conclusion: "Un condensateur s’oppose aux variations brusques de tension. Il se charge et se décharge selon une exponentielle de constante de temps τ = R × C : la tension atteint environ 63 % de sa valeur finale après τ et presque 100 % après 5τ."
  },
  {
    id: "rectifier",
    shortTitle: "4. Redressement",
    title: "TP 4 — Redressement simple alternance",
    objective: "Redresser une tension sinusoïdale avec une diode 1N4007 puis lisser le signal grâce à un condensateur en parallèle sur la charge.",
    materials: [
      "1 diode 1N4007",
      "1 résistance de charge (ex. 1 kΩ)",
      "1 condensateur (470 µF)",
      "GBF (Sinus) & Oscilloscope"
    ],
    steps: [
      {
        id: "rec_1",
        text: "Placer une diode 1N4007 sur la platine.",
        hint: "Vous la trouverez dans « Condensateurs & Semi-conducteurs ».",
        rule: { type: "has_module", moduleType: "diode" }
      },
      {
        id: "rec_2",
        text: "Câbler la diode en série avec une résistance de charge entre +V et GND.",
        hint: "Branchez +V sur l’anode de la diode, la cathode sur la résistance de charge, et l’autre bout de la résistance sur GND.",
        rule: { type: "diode_load_series" }
      },
      {
        id: "rec_3",
        text: "Régler l’alimentation sur ON en mode Sinus (GBF).",
        hint: "Cliquez sur ON puis sur « Sinus » (ex. 10 V, 20 Hz).",
        rule: { type: "psu_wave_on", wave: "sine" }
      },
      {
        id: "rec_4",
        text: "Observer la tension redressée en sortie avec l’oscilloscope (CH1 ou CH2 + GND).",
        hint: "Reliez CH2 (ou CH1) sur le nœud de sortie (cathode / résistance) et la masse GND de l’oscilloscope au GND.",
        rule: { type: "scope_on_rectified_output" }
      },
      {
        id: "rec_5",
        text: "Ajouter un condensateur (ex. 470 µF) en dérivation aux bornes de la résistance de charge.",
        hint: "Branchez le condensateur entre la cathode (sortie) et GND, borne + vers la cathode, pour lisser la tension.",
        rule: { type: "capacitor_parallel_with_load" }
      }
    ],
    conclusion: "En ne conduisant que lorsque son anode est positive par rapport à sa cathode (seuil ≈ 0,7 V), la diode 1N4007 supprime l’alternance négative. Le condensateur en parallèle sur la charge maintient la tension entre deux crêtes et réduit fortement l’ondulation."
  }
];
