import { AdventureLocation, AdventureType, ModuleCharacter, PurchaseLink, SystemFamily } from './module.model';

/** Every system family the data model allows. */
export const SYSTEM_FAMILIES: readonly SystemFamily[] = ['D&D', 'OSR', 'Pathfinder', 'CoC', 'Sci-Fi', 'Universal', 'Other'];

/** Every adventure type the data model allows. */
export const ADVENTURE_TYPES: readonly AdventureType[] = [
  'dungeon_crawl', 'city_adventure', 'wilderness_exploration', 'monster_hunt', 'mystery',
  'political_intrigue', 'horror', 'heist', 'sandbox', 'hex_crawl', 'other',
];

/** Every character role the data model allows. */
export const CHARACTER_ROLES: readonly ModuleCharacter['role'][] = [
  'villain', 'ally', 'neutral', 'quest_giver', 'boss', 'minion', 'rival', 'victim', 'mysterious',
];

/** Every alignment the data model allows. */
export const ALIGNMENTS: readonly ModuleCharacter['alignment'][] = [
  'lawful_good', 'neutral_good', 'chaotic_good', 'lawful_neutral', 'neutral',
  'chaotic_neutral', 'lawful_evil', 'neutral_evil', 'chaotic_evil', 'unknown',
];

/** Every location type the data model allows. */
export const LOCATION_TYPES: readonly AdventureLocation['type'][] = [
  'dungeon', 'town', 'wilderness', 'building', 'cave', 'ruins', 'temple', 'castle', 'underground', 'planar', 'other',
];

/** Every purchase format the data model allows. */
export const PURCHASE_FORMATS: readonly PurchaseLink['format'][] = ['pdf', 'print', 'pdf_and_print', 'digital'];
