// Reader-verified historical spelling corrections. Each target is an exact
// synonym in the bundled CoL release; no new taxonomic assertion is made.
export const REVIEWED_SPELLINGS = [
  ["Aphyosemion spurelli","Aphyosemion spurrelli"],
  ["Fundulopanchax spurelli","Fundulopanchax spurrelli"],
  ["Aphyosemion multicolour","Aphyosemion multicolor"],
  ["Fundulopanchax multicolour","Fundulopanchax multicolor"]
];

// Reader- or literature-confirmed alternative combinations absent from the release.
// Keep separately attributed, and never override a conflicting CoL name.
export const REVIEWED_COMBINATIONS = [
  ["Chromaphyosemion volcanum","Aphyosemion volcanum"],
  // Historical combination documented in Eschmeyer's Catalog of Fishes, spid 55091.
  ["Chromaphyosemion bitaeniatum","Aphyosemion bitaeniatum"],
  // Catalog of Fishes spid 32055, 32076 and 60065 (original subgenus).
  ["Chromaphyosemion bivittatum","Aphyosemion bivittatum"],
  ["Chromaphyosemion loennbergii","Aphyosemion loennbergii"],
  ["Chromaphyosemion poliaki","Aphyosemion poliaki"],
  // Hubbs, Studies of the fishes of the order Cyprinodontes, synonymy
  // cites Regan (1907) under Pseudoxiphophorus bimaculatus. See also
  // ETYFish Cyprinodontiformes (part 4), Poeciliidae, Priapichthys annectens.
  ["Gambusia bimaculata","Pseudoxiphophorus bimaculatus"],
  // Dias et al. (2024) Callichthyidae generic revision (Corydoras split)
  // for iconic aquarium species not yet re-assigned in CoL 2026-10-16 XR.
  ["Hoplisoma panda","Corydoras panda"],
  ["Hoplisoma sterbai","Corydoras sterbai"],
  ["Hoplisoma adolfoi","Corydoras adolfoi"],
  ["Hoplisoma duplicareum","Corydoras duplicareus"],
  ["Hoplisoma metae","Corydoras metae"],
  ["Hoplisoma julii","Corydoras julii"],
  ["Hoplisoma trilineatum","Corydoras trilineatus"],
  ["Hoplisoma habrosum","Corydoras habrosus"],
  ["Hoplisoma schwartzi","Corydoras schwartzi"],
  ["Osteogaster aenea","Corydoras aeneus"],
  ["Osteogaster eques","Corydoras eques"],
  ["Brochis splendens","Corydoras splendens"],
  ["Brochis multiradiata","Corydoras multiradiatus"],
  ["Gastrodermus hastatus","Corydoras hastatus"],
  ["Gastrodermus elegans","Corydoras elegans"]
];
