"""Canonical tag hierarchy: seed tree, normalization, and placement suggestions."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

DIMENSIONS = ("genre", "instrument", "role", "fx", "character")


@dataclass(frozen=True)
class HierarchyNode:
    id: str
    label: str
    parent_id: str | None
    dimension: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "label": self.label,
            "parent_id": self.parent_id,
            "dimension": self.dimension,
        }


@dataclass(frozen=True)
class SuggestedPlacement:
    parent_id: str | None
    dimension: str
    confidence: float
    reason: str


def _slug(text: str) -> str:
    s = text.strip().lower().replace("&", "and")
    for ch in " /'":
        s = s.replace(ch, "_")
    while "__" in s:
        s = s.replace("__", "_")
    return s.strip("_")


# (id, label, parent_id, dimension)
_SEED_NODE_ROWS: list[tuple[str, str, str | None, str]] = [
    # Genre roots
    ("genre.electronic", "Electronic", None, "genre"),
    ("genre.house", "House", "genre.electronic", "genre"),
    ("genre.deep_house", "Deep House", "genre.house", "genre"),
    ("genre.tech_house", "Tech House", "genre.house", "genre"),
    ("genre.progressive_house", "Progressive House", "genre.house", "genre"),
    ("genre.tropical_house", "Tropical House", "genre.house", "genre"),
    ("genre.future_house", "Future House", "genre.house", "genre"),
    ("genre.big_room_house", "Big Room House", "genre.house", "genre"),
    ("genre.slap_house", "Slap House", "genre.house", "genre"),
    ("genre.electro_house", "Electro House", "genre.house", "genre"),
    ("genre.afro_house", "Afro House", "genre.house", "genre"),
    ("genre.melodic_house", "Melodic House", "genre.house", "genre"),
    ("genre.stutter_house", "Stutter House", "genre.house", "genre"),
    ("genre.bass_house", "Bass House", "genre.house", "genre"),
    ("genre.funky_house", "Funky House", "genre.house", "genre"),
    ("genre.techno", "Techno", "genre.electronic", "genre"),
    ("genre.melodic_techno", "Melodic Techno", "genre.techno", "genre"),
    ("genre.trance", "Trance", "genre.electronic", "genre"),
    ("genre.psy_trance", "Psy Trance", "genre.trance", "genre"),
    ("genre.progressive_trance", "Progressive Trance", "genre.trance", "genre"),
    ("genre.drum_and_bass", "Drum and Bass", "genre.electronic", "genre"),
    ("genre.neurofunk", "Neurofunk", "genre.drum_and_bass", "genre"),
    ("genre.jungle", "Jungle", "genre.drum_and_bass", "genre"),
    ("genre.dubstep", "Dubstep", "genre.electronic", "genre"),
    ("genre.tearout_dubstep", "Tearout Dubstep", "genre.dubstep", "genre"),
    ("genre.edm", "EDM", "genre.electronic", "genre"),
    ("genre.future_bass", "Future Bass", "genre.electronic", "genre"),
    ("genre.uk_garage", "UK Garage", "genre.electronic", "genre"),
    ("genre.speed_garage", "Speed Garage", "genre.uk_garage", "genre"),
    ("genre.bass_music", "Bass Music", "genre.electronic", "genre"),
    ("genre.breakbeat", "Breakbeat", "genre.electronic", "genre"),
    ("genre.breakcore", "Breakcore", "genre.breakbeat", "genre"),
    ("genre.idm", "IDM", "genre.electronic", "genre"),
    ("genre.chiptune", "Chiptune", "genre.electronic", "genre"),
    ("genre.hip_hop", "Hip Hop", None, "genre"),
    ("genre.trap", "Trap", "genre.hip_hop", "genre"),
    ("genre.trap_edm", "Trap EDM", "genre.trap", "genre"),
    ("genre.drill", "Drill", "genre.trap", "genre"),
    ("genre.uk_drill", "UK Drill", "genre.trap", "genre"),
    ("genre.drift_phonk", "Drift Phonk", "genre.trap", "genre"),
    ("genre.rage", "Rage", "genre.trap", "genre"),
    ("genre.boom_bap", "Boom Bap", "genre.hip_hop", "genre"),
    ("genre.lo_fi_hip_hop", "Lo-fi Hip Hop", "genre.hip_hop", "genre"),
    ("genre.pop", "Pop", None, "genre"),
    ("genre.hyperpop", "Hyperpop", "genre.pop", "genre"),
    ("genre.synth_pop", "Synth-Pop", "genre.pop", "genre"),
    ("genre.indie_pop", "Indie Pop", "genre.pop", "genre"),
    ("genre.indie_electronic", "Indie Electronic", "genre.electronic", "genre"),
    ("genre.rnb", "RnB", None, "genre"),
    ("genre.soul", "Soul", None, "genre"),
    ("genre.neo_soul", "Neo Soul", "genre.soul", "genre"),
    ("genre.future_soul", "Future Soul", "genre.soul", "genre"),
    ("genre.disco", "Disco", None, "genre"),
    ("genre.nu_disco", "Nu Disco", "genre.disco", "genre"),
    ("genre.funk", "Funk", None, "genre"),
    ("genre.jazz", "Jazz", None, "genre"),
    ("genre.rock", "Rock", None, "genre"),
    ("genre.heavy_metal", "Heavy Metal", "genre.rock", "genre"),
    ("genre.ambient", "Ambient", None, "genre"),
    ("genre.chillout", "Chillout", "genre.ambient", "genre"),
    ("genre.downtempo", "Downtempo", "genre.ambient", "genre"),
    ("genre.synthwave", "Synthwave", None, "genre"),
    ("genre.cinematic", "Cinematic", None, "genre"),
    ("genre.science_fiction", "Science Fiction", "genre.cinematic", "genre"),
    ("genre.game_audio", "Game Audio", None, "genre"),
    ("genre.reggaeton", "Reggaeton", None, "genre"),
    ("genre.afropop_and_afrobeats", "Afropop & Afrobeats", None, "genre"),
    ("genre.amapiano", "Amapiano", None, "genre"),
    ("genre.dancehall", "Dancehall", None, "genre"),
    # Instruments
    ("instrument.drums", "Drums / Percussion", None, "instrument"),
    ("instrument.kick", "Kick", "instrument.drums", "instrument"),
    ("instrument.snare", "Snare", "instrument.drums", "instrument"),
    ("instrument.hihat", "Hi-Hat", "instrument.drums", "instrument"),
    ("instrument.closed_hihat", "Closed Hi-Hat", "instrument.hihat", "instrument"),
    ("instrument.open_hihat", "Open Hi-Hat", "instrument.hihat", "instrument"),
    ("instrument.clap", "Clap", "instrument.drums", "instrument"),
    ("instrument.cymbal", "Cymbal", "instrument.drums", "instrument"),
    ("instrument.crash", "Crash", "instrument.cymbal", "instrument"),
    ("instrument.tom", "Tom", "instrument.drums", "instrument"),
    ("instrument.rim", "Rim / Sidestick", "instrument.drums", "instrument"),
    ("instrument.percussion", "Percussion", "instrument.drums", "instrument"),
    ("instrument.shaker", "Shaker", "instrument.percussion", "instrument"),
    ("instrument.snap", "Snap", "instrument.drums", "instrument"),
    ("instrument.drum_machine", "Drum Machine", "instrument.drums", "instrument"),
    ("instrument.808", "808 Bass", "instrument.drum_machine", "instrument"),
    ("instrument.synth", "Synth", None, "instrument"),
    ("instrument.bass", "Bass", None, "instrument"),
    ("instrument.guitar", "Guitar", None, "instrument"),
    ("instrument.keys", "Keys / Piano", None, "instrument"),
    ("instrument.piano", "Piano", "instrument.keys", "instrument"),
    ("instrument.vocals", "Vocals", None, "instrument"),
    ("instrument.male_vocal", "Male Vocal", "instrument.vocals", "instrument"),
    ("instrument.female_vocal", "Female Vocal", "instrument.vocals", "instrument"),
    ("instrument.choir", "Choir", "instrument.vocals", "instrument"),
    ("instrument.brass", "Brass / Woodwinds", None, "instrument"),
  # Role
    ("role.melody", "Melody", None, "role"),
    ("role.chords", "Chords / Harmony", None, "role"),
    ("role.groove", "Rhythm / Groove", None, "role"),
    ("role.tops", "Tops", "role.groove", "role"),
    ("role.fill", "Fill", "role.groove", "role"),
    ("role.pad", "Pad / Texture", None, "role"),
    ("role.hook", "Hook", None, "role"),
    ("role.songstarter", "Songstarter", None, "role"),
    ("role.melodic_stack", "Melodic Stack", None, "role"),
    # FX
    ("fx.fx", "FX", None, "fx"),
    ("fx.riser", "Riser", "fx.fx", "fx"),
    ("fx.impact", "Impact", "fx.fx", "fx"),
    ("fx.sweep", "Sweep", "fx.fx", "fx"),
    ("fx.texture", "Texture / Atmosphere", None, "fx"),
    ("fx.drone", "Drone", "fx.texture", "fx"),
    ("fx.atmosphere", "Atmosphere", "fx.texture", "fx"),
    ("fx.foley", "Foley", None, "fx"),
    # Character
    ("character.processing", "Processing", None, "character"),
    ("character.wet", "Wet", "character.processing", "character"),
    ("character.dry", "Dry", "character.processing", "character"),
    ("character.distorted", "Distorted", "character.processing", "character"),
    ("character.lo_fi", "Lo-fi", "character.processing", "character"),
    ("character.retro", "Retro", None, "character"),
    ("character.tonal", "Tonal", None, "character"),
    ("character.punchy", "Punchy", None, "character"),
]

# Raw Splice tag string -> hierarchy node id (leaf)
_RAW_ALIASES: dict[str, str] = {
    "deep house": "genre.deep_house",
    "tech house": "genre.tech_house",
    "progressive house": "genre.progressive_house",
    "tropical house": "genre.tropical_house",
    "future house": "genre.future_house",
    "big room house": "genre.big_room_house",
    "slap house": "genre.slap_house",
    "electro house": "genre.electro_house",
    "afro house": "genre.afro_house",
    "melodic house": "genre.melodic_house",
    "stutter house": "genre.stutter_house",
    "bass house": "genre.bass_house",
    "funky house": "genre.funky_house",
    "melodic techno": "genre.melodic_techno",
    "psy trance": "genre.psy_trance",
    "progressive trance": "genre.progressive_trance",
    "drum and bass": "genre.drum_and_bass",
    "tearout dubstep": "genre.tearout_dubstep",
    "future bass": "genre.future_bass",
    "uk garage": "genre.uk_garage",
    "speed garage": "genre.speed_garage",
    "bass music": "genre.bass_music",
    "trap edm": "genre.trap_edm",
    "uk drill": "genre.uk_drill",
    "drift phonk": "genre.drift_phonk",
    "lo-fi hip hop": "genre.lo_fi_hip_hop",
    "lo fi hip hop": "genre.lo_fi_hip_hop",
    "boom bap": "genre.boom_bap",
    "synth-pop": "genre.synth_pop",
    "synth pop": "genre.synth_pop",
    "indie pop": "genre.indie_pop",
    "indie electronic": "genre.indie_electronic",
    "neo soul": "genre.neo_soul",
    "future soul": "genre.future_soul",
    "nu disco": "genre.nu_disco",
    "heavy metal": "genre.heavy_metal",
    "science fiction": "genre.science_fiction",
    "game audio": "genre.game_audio",
    "afropop & afrobeats": "genre.afropop_and_afrobeats",
    "house": "genre.house",
    "techno": "genre.techno",
    "trance": "genre.trance",
    "dubstep": "genre.dubstep",
    "edm": "genre.edm",
    "hip hop": "genre.hip_hop",
    "trap": "genre.trap",
    "drill": "genre.drill",
    "rage": "genre.rage",
    "pop": "genre.pop",
    "hyperpop": "genre.hyperpop",
    "rnb": "genre.rnb",
    "soul": "genre.soul",
    "disco": "genre.disco",
    "funk": "genre.funk",
    "jazz": "genre.jazz",
    "rock": "genre.rock",
    "ambient": "genre.ambient",
    "chillout": "genre.chillout",
    "downtempo": "genre.downtempo",
    "synthwave": "genre.synthwave",
    "cinematic": "genre.cinematic",
    "reggaeton": "genre.reggaeton",
    "amapiano": "genre.amapiano",
    "dancehall": "genre.dancehall",
    "idm": "genre.idm",
    "chiptune": "genre.chiptune",
    "breakbeat": "genre.breakbeat",
    "breakcore": "genre.breakcore",
    "jungle": "genre.jungle",
    "neurofunk": "genre.neurofunk",
    "lo-fi": "character.lo_fi",
    "drums": "instrument.drums",
    "kicks": "instrument.kick",
    "kick": "instrument.kick",
    "snares": "instrument.snare",
    "snare": "instrument.snare",
    "hats": "instrument.hihat",
    "closed": "instrument.closed_hihat",
    "open": "instrument.open_hihat",
    "claps": "instrument.clap",
    "clap": "instrument.clap",
    "cymbals": "instrument.cymbal",
    "crash": "instrument.crash",
    "toms": "instrument.tom",
    "rims": "instrument.rim",
    "percussion": "instrument.percussion",
    "shakers": "instrument.shaker",
    "snaps": "instrument.snap",
    "808": "instrument.808",
    "909": "instrument.drum_machine",
    "synth": "instrument.synth",
    "bass": "instrument.bass",
    "guitar": "instrument.guitar",
    "keys": "instrument.keys",
    "piano": "instrument.piano",
    "vocals": "instrument.vocals",
    "male": "instrument.male_vocal",
    "female": "instrument.female_vocal",
    "choir": "instrument.choir",
    "brass & woodwinds": "instrument.brass",
    "melody": "role.melody",
    "chords": "role.chords",
    "grooves": "role.groove",
    "tops": "role.tops",
    "fills": "role.fill",
    "pads": "role.pad",
    "hooks": "role.hook",
    "songstarters": "role.songstarter",
    "melodic stack": "role.melodic_stack",
    "fx": "fx.fx",
    "risers": "fx.riser",
    "impacts": "fx.impact",
    "sweeps": "fx.sweep",
    "textures": "fx.texture",
    "drones": "fx.drone",
    "atmospheres": "fx.atmosphere",
    "foley": "fx.foley",
    "wet": "character.wet",
    "dry": "character.dry",
    "distorted": "character.distorted",
    "retro": "character.retro",
    "tonal": "character.tonal",
    "punchy": "character.punchy",
}


def seed_nodes() -> list[HierarchyNode]:
    return [HierarchyNode(id=r[0], label=r[1], parent_id=r[2], dimension=r[3]) for r in _SEED_NODE_ROWS]


@dataclass
class TagHierarchy:
    """In-memory hierarchy with alias lookup."""

    nodes: dict[str, HierarchyNode] = field(default_factory=dict)
    aliases: dict[str, str] = field(default_factory=dict)

    @classmethod
    def from_seed(cls) -> TagHierarchy:
        h = cls()
        for node in seed_nodes():
            h.nodes[node.id] = node
            h.aliases[_slug(node.label)] = node.id
            h.aliases[node.label.lower()] = node.id
        for raw, node_id in _RAW_ALIASES.items():
            h.aliases[raw.strip().lower()] = node_id
        return h

    @classmethod
    def from_db_rows(cls, rows: list[dict[str, Any]]) -> TagHierarchy:
        h = cls.from_seed()
        for row in rows:
            node = HierarchyNode(
                id=str(row["id"]),
                label=str(row["label"]),
                parent_id=row.get("parent_id"),
                dimension=str(row["dimension"]),
            )
            h.nodes[node.id] = node
            h.aliases[node.label.lower()] = node.id
        return h

    def add_node(self, node: HierarchyNode, raw_aliases: list[str] | None = None) -> None:
        if node.parent_id and node.parent_id not in self.nodes:
            raise ValueError(f"unknown parent_id {node.parent_id}")
        self.nodes[node.id] = node
        self.aliases[node.label.lower()] = node.id
        if raw_aliases:
            for a in raw_aliases:
                self.aliases[a.strip().lower()] = node.id

    def resolve_leaf_id(self, raw_tag: str) -> str | None:
        key = raw_tag.strip().lower()
        if key in self.aliases:
            return self.aliases[key]
        slug = _slug(key)
        for node_id, node in self.nodes.items():
            if _slug(node.label) == slug:
                return node_id
        return None

    def path_to_root(self, leaf_id: str) -> list[HierarchyNode]:
        path: list[HierarchyNode] = []
        current: str | None = leaf_id
        seen: set[str] = set()
        while current and current not in seen:
            seen.add(current)
            node = self.nodes.get(current)
            if node is None:
                break
            path.append(node)
            current = node.parent_id
        path.reverse()
        return path

    def normalize_tag(self, raw_tag: str) -> list[HierarchyNode]:
        leaf = self.resolve_leaf_id(raw_tag)
        if leaf is None:
            return []
        return self.path_to_root(leaf)

    def node_ids_with_ancestors(self, raw_tag: str) -> list[str]:
        return [n.id for n in self.normalize_tag(raw_tag)]

    def get_ancestors(self, tag_id: str) -> list[str]:
        path = self.path_to_root(tag_id)
        return [n.id for n in path[:-1]]

    def get_descendants(self, tag_id: str) -> list[str]:
        out: list[str] = []

        def walk(parent: str) -> None:
            for nid, node in self.nodes.items():
                if node.parent_id == parent:
                    out.append(nid)
                    walk(nid)

        walk(tag_id)
        return out

    def expanded_filter_ids(self, selected_ids: list[str]) -> set[str]:
        expanded: set[str] = set()
        for sid in selected_ids:
            expanded.add(sid)
            expanded.update(self.get_descendants(sid))
        return expanded

    def suggest_placement(
        self,
        raw_tag: str,
        co_tags: list[str] | None = None,
    ) -> list[SuggestedPlacement]:
        raw = raw_tag.strip().lower()
        suggestions: list[SuggestedPlacement] = []

        for parent_label, parent_id in (
            ("house", "genre.house"),
            ("hip hop", "genre.hip_hop"),
            ("trap", "genre.trap"),
            ("pop", "genre.pop"),
            ("electronic", "genre.electronic"),
            ("drums", "instrument.drums"),
            ("synth", "instrument.synth"),
        ):
            if parent_label in raw and parent_id in self.nodes:
                suggestions.append(
                    SuggestedPlacement(
                        parent_id=parent_id,
                        dimension=self.nodes[parent_id].dimension,
                        confidence=0.75,
                        reason=f"contains '{parent_label}'",
                    )
                )

        if co_tags:
            dim_counts: dict[str, int] = {}
            parent_counts: dict[str, int] = {}
            for ct in co_tags:
                leaf = self.resolve_leaf_id(ct)
                if not leaf:
                    continue
                path = self.path_to_root(leaf)
                if not path:
                    continue
                dim_counts[path[-1].dimension] = dim_counts.get(path[-1].dimension, 0) + 1
                if len(path) >= 2:
                    pid = path[-2].id
                    parent_counts[pid] = parent_counts.get(pid, 0) + 1
            if parent_counts:
                best_parent = max(parent_counts, key=parent_counts.get)
                suggestions.append(
                    SuggestedPlacement(
                        parent_id=best_parent,
                        dimension=self.nodes[best_parent].dimension,
                        confidence=0.6,
                        reason="co-occurrence with mapped tags",
                    )
                )
            elif dim_counts:
                best_dim = max(dim_counts, key=dim_counts.get)
                suggestions.append(
                    SuggestedPlacement(
                        parent_id=None,
                        dimension=best_dim,
                        confidence=0.4,
                        reason="co-tag dimension hint",
                    )
                )

        if not suggestions:
            suggestions.append(
                SuggestedPlacement(
                    parent_id=None,
                    dimension="genre",
                    confidence=0.2,
                    reason="default",
                )
            )

        seen: set[tuple[str | None, str]] = set()
        unique: list[SuggestedPlacement] = []
        for s in sorted(suggestions, key=lambda x: -x.confidence):
            key = (s.parent_id, s.dimension)
            if key in seen:
                continue
            seen.add(key)
            unique.append(s)
        return unique

    def to_tree_list(self) -> list[dict[str, Any]]:
        return [n.to_dict() for n in sorted(self.nodes.values(), key=lambda n: n.id)]


def default_node_id_for_label(label: str, dimension: str, parent_id: str | None) -> str:
    base = _slug(label)
    return f"{dimension}.{base}" if not base.startswith(f"{dimension}.") else base