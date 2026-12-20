// A new skin for an existing boss keeps the encounter id, the scripted
// moves and the previous body as a fallback for older asset bundles.
export const BOSS_BODIES = {
  hf_skrit: 'dawn_skrit',
  hf_skrat: 'dawn_skrat',
  bv_maldrec: 'dawn_maldrec',
  bv_sorvane: 'dawn_sorvane',
  bv_garrow: 'dawn_garrow',
  bv_gault: 'dawn_gault',
  hd_hrymgar: 'dawn_hrymgar',
  dv_bloat: 'dawn_bloat',
  sh_mouldfang: 'dawn_mouldfang',
  sh_morel: 'dawn_morel',
  ph_dollmaker: 'dawn_dollmaker',
  kb_golem: 'dawn_ossuary',
  rd_penwarden: 'dawn_warden',
  rd_carrow: 'dawn_oswin',
  wb_ossuary_king: 'dawn_boneking',
};

// The specialists fill one ordinary place in a pack. Each champion
// takes the existing leader's slot at a named lair on the surface.
// [model, combat template, display name, special move]
export const PACK_SPECIALISTS = {
  hf_diggings: ['dawn_pitrat', 'kobold_1', 'VEIN RIPPER', 'ram'],
  bv_chapel: ['dawn_vicar', 'plague_knight_black', 'HOLLOW VICAR', 'rally'],
  hd_galleries: ['dawn_ibex', 'goatman_white', 'SLEET HORN', 'frost'],
  dv_strong: ['dawn_sinker', 'possessed_man_1', 'ANCHOR DEAD', 'quake'],
  sh_veil: ['dawn_lichen', 'mannequin_1', 'VEIL BLOOM', 'puff'],
  ph_props: ['dawn_jack', 'mannequin_1', 'TRAPDOOR JACK', 'fan'],
  kb_shields: ['dawn_tombshield', 'plague_knight_black', 'URN GUARD', 'guard'],
  ed_shards_east: ['dawn_rift', 'night_demon_blue', 'RIFT APOSTLE', 'void'],
  pw_cinder: ['dawn_chimney', 'possessed_man_1', 'SOOT LUNG', 'trail'],
  ps_market: ['dawn_crab', 'possessed_man_2', 'SHELL BROKER', 'salt'],
  pc_mages: ['dawn_sepulchre', 'necromancer_2', 'MORTUARY SCRIBE', 'suture'],
  pa_dukes: ['dawn_maskduke', 'mannequin_2', 'COPPER DUKE', 'pendulum'],
  cl_forge: ['dawn_slag', 'night_demon_red', 'SLAG EATER', 'trail'],
  cm_conserv: ['dawn_thorn', 'mannequin_1', 'BRIAR LADY', 'puff'],
  ib_rank_w: ['dawn_riveter', 'velscour_knight_3', 'RIVET SERGEANT', 'ram'],
  ch_crypt: ['dawn_mourner', 'possessed_knight_1', 'ECLIPSE GUARD', 'guard'],
  cd_chained: ['dawn_lockbook', 'necromancer_f1', 'LOCKBINDER', 'suture'],
  da_leaves: ['dawn_kelp', 'necromancer_3', 'EEL ARCHIVIST', 'salt'],
  tp_eyes: ['dawn_varnish', 'night_demon_blue', 'WATCHING CANVAS', 'fan'],
  au_cold: ['dawn_brine', 'possessed_man_2', 'VAT ESCAPEE', 'frost'],
  cw_train: ['dawn_pinion', 'kobold_armored_1', 'GEAR GNAWER', 'pendulum'],
  mc_larder: ['dawn_meat', 'possessed_man_1', 'HIDE THIEF', 'sickles'],
  oc_nave_n: ['dawn_chime', 'velscour_knight_4', 'KNELL BEARER', 'quake'],
  hm_maze: ['dawn_facet', 'night_demon_blue', 'PRISM STALKER', 'guard'],
  rd_gaolers: ['dawn_turnkey', 'velscour_knight_1', 'RED TURNKEY', 'sweep'],
};

export const LAIR_CHAMPIONS = {
  phobos_boneyards: ['dawn_ashcount', 'skeleton_knight_giant', 'BONE TAXMAN', 'quake'],
  phobos_barracks: ['dawn_warrant', 'velscour_lancer', 'WARRANT OFFICER', 'lance'],
  phobos_approach: ['dawn_bridge', 'possessed_knight_1', 'TOLL CAPTAIN', 'guard'],
  phobos_mages: ['dawn_lens', 'necromancer_lord_2', 'LENS MASTER', 'void'],
  out_kilns: ['dawn_flue', 'plague_giant_1', 'FLUE GIANT', 'trail'],
  out_lazar: ['dawn_orderly', 'necromancer_2', 'LAZAR SURGEON', 'suture'],
  out_knackers: ['dawn_flenser', 'werewolf_brown', 'TALLOW WOLF', 'sickles'],
  castle_drill: ['dawn_marshal', 'velscour_lancer_2', 'DRILL MASTER', 'ram'],
  castle_sally: ['dawn_sortie', 'possessed_knight_1', 'SALLY PORT REAVER', 'sweep'],
  castle_terrace: ['dawn_coronet', 'night_demon_red', 'CROWN FIEND', 'ring'],
  vigil_guard: ['dawn_bastion', 'velscour_lancer', 'BLACKVIGIL WATCH', 'lance'],
  gallows_plague: ['dawn_gibbet', 'plague_giant_armored', 'HANGMAN GIANT', 'quake'],
  lantern_keepers: ['dawn_keeper', 'necromancer_lord', 'LANTERN PROPHET', 'void'],
  march_wolf: ['dawn_dune', 'werewolf_brown', 'DUST HOWLER', 'howl'],
  march_riders: ['dawn_rider', 'velscour_lancer_3', 'LAST RIDER', 'lance'],
  dark_goblins_nw: ['dawn_blackcap', 'goblin_green_armored_2', 'BLACKCAP', 'puff'],
  frost_wolf: ['dawn_snowblind', 'werewolf_brown', 'SNOWBLIND', 'frost'],
  thorn_ram: ['dawn_briarhorn', 'goatman_black', 'BRIARHORN', 'ram'],
  quarry_kobolds: ['dawn_stonejaw', 'kobold_armored_3', 'STONEJAW', 'quake'],
  rust_warband: ['dawn_rust', 'goblin_red_armored_2', 'RUST CHIEF', 'fan'],
  charmill_possessed: ['dawn_miller', 'possessed_man_2', 'CHARRED MILLER', 'trail'],
  waste_golem: ['dawn_slagbone', 'bone_golem', 'CINDER COLOSSUS', 'ring'],
  moor_knight: ['dawn_bogking', 'skeleton_knight_giant', 'MOOR KING', 'sweep'],
  marshal_rd_plague: ['dawn_roadpox', 'plague_giant_1', 'ROADSIDE SAINT', 'puff'],
};

export const SIGNATURES = [...Object.values(PACK_SPECIALISTS), ...Object.values(LAIR_CHAMPIONS)];
