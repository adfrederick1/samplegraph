# Splice Tag Data Analysis

Analysis of the tag taxonomy from the local Splice `sounds.db`, performed to
inform Phase 4 filter/collection design and Phase 5 multilabel classifier
architecture.

---

## 1. Dataset Overview

| Metric | Value |
|--------|-------|
| Total samples | 1,108 |
| Distinct packs | 405 |
| Distinct pack genres | 76 |
| Unique individual tags | ~300 |
| Samples with tags | 1,108 (100%) |
| Sample type split | 643 oneshot / 465 loop |
| Tags per sample (min / avg / max) | 2 / 5.46 / 11 |
| Samples with BPM | 547 (49.4%) |
| Samples with key | 441 (39.8%) |

### Tag Count Distribution

| Tags per sample | Sample count |
|-----------------|-------------|
| 2 | 6 |
| 3 | 71 |
| 4 | 316 |
| 5 | 268 |
| 6 | 169 |
| 7 | 102 |
| 8 | 116 |
| 9 | 42 |
| 10 | 12 |
| 11 | 6 |

The modal sample has 4 tags, but there is a secondary hump at 7-8 tags.
Hyperpop and cinematic packs tend toward the higher end (7-11 tags per
sample).

---

## 2. Top Tags by Frequency

Tags occurring 20+ times across all 1,108 samples:

| Tag | Count | % of samples |
|-----|-------|-------------|
| pop | 487 | 43.9% |
| drums | 479 | 43.2% |
| hyperpop | 274 | 24.7% |
| botanica | 222 | 20.0% |
| fx | 208 | 18.8% |
| vocals | 171 | 15.4% |
| snares | 158 | 14.3% |
| synth | 153 | 13.8% |
| indie electronic | 126 | 11.4% |
| percussion | 120 | 10.8% |
| trap | 119 | 10.7% |
| cinematic | 105 | 9.5% |
| hip hop | 104 | 9.4% |
| edm | 101 | 9.1% |
| male | 88 | 7.9% |
| songstarters | 83 | 7.5% |
| melodic stack | 83 | 7.5% |
| house | 81 | 7.3% |
| hats | 81 | 7.3% |
| melody | 74 | 6.7% |
| disco | 63 | 5.7% |
| textures | 62 | 5.6% |
| future bass | 62 | 5.6% |
| kicks | 59 | 5.3% |
| rnb | 58 | 5.2% |
| funk | 58 | 5.2% |
| live sounds | 56 | 5.1% |
| chords | 56 | 5.1% |
| adlib | 56 | 5.1% |
| synth-pop | 54 | 4.9% |
| synthwave | 50 | 4.5% |
| chops | 50 | 4.5% |
| claps | 49 | 4.4% |
| tops | 48 | 4.3% |
| bass | 44 | 4.0% |
| kshmr | 40 | 3.6% |
| cymbals | 40 | 3.6% |
| fills | 38 | 3.4% |
| retro | 34 | 3.1% |
| tonal | 32 | 2.9% |
| deep house | 31 | 2.8% |
| soul | 30 | 2.7% |
| trap edm | 30 | 2.7% |
| electric | 30 | 2.7% |
| tearout dubstep | 29 | 2.6% |
| risers | 29 | 2.6% |
| closed | 29 | 2.6% |
| guitar | 26 | 2.3% |
| impacts | 24 | 2.2% |
| noise | 23 | 2.1% |
| wet | 22 | 2.0% |
| keys | 22 | 2.0% |
| grooves | 22 | 2.0% |
| arp | 22 | 2.0% |
| ambient | 22 | 2.0% |
| plucks | 21 | 1.9% |
| tech house | 20 | 1.8% |
| rock | 20 | 1.8% |
| glitch | 20 | 1.8% |

**Key observation:** "pop" and "drums" dominate (43%+ each). "hyperpop" and
"botanica" are inflated because a single pack ("droplets, a demotapes
moment") contributes 222 samples. The top 10 tags account for a
disproportionate share of assignments.

---

## 3. Pack Genre Distribution (Top 20)

| Pack genre | Sample count |
|------------|-------------|
| hyperpop | 276 |
| pop | 236 |
| trap | 74 |
| disco | 58 |
| cinematic | 50 |
| edm | 49 |
| synthwave | 35 |
| hip hop | 33 |
| future bass | 26 |
| rnb | 23 |
| drums | 18 |
| tearout dubstep | 17 |
| house | 15 |
| tropical house | 13 |
| trap edm | 13 |
| tech house | 10 |
| deep house | 9 |
| progressive house | 8 |
| uk garage | 7 |
| live sounds | 7 |

There are 76 distinct pack genres, with an extreme long tail -- 44 genres
have <= 3 samples.

---

## 4. The Core Problem: Flat Tags Mixing Orthogonal Dimensions

Splice tags are a flat comma-separated list with no hierarchy or
dimensional typing. The same tag field mixes at least **8 distinct
semantic dimensions**:

### 4.1 Genre and Subgenre Tags

Tags that describe the musical genre/style of a sample. These have
natural hierarchical relationships.

| Tag | Count | Likely parent |
|-----|-------|--------------|
| pop | 487 | (root genre) |
| hyperpop | 274 | pop |
| trap | 119 | hip hop |
| hip hop | 104 | (root genre) |
| edm | 101 | (root genre) |
| house | 81 | (root genre) |
| disco | 63 | (root genre) |
| future bass | 62 | edm |
| rnb | 58 | (root genre) |
| funk | 58 | (root genre) |
| synth-pop | 54 | pop, electronic |
| synthwave | 50 | electronic |
| deep house | 31 | house |
| soul | 30 | (root genre) |
| trap edm | 30 | edm, trap |
| tearout dubstep | 29 | dubstep |
| tech house | 20 | house |
| rock | 20 | (root genre) |
| dubstep | 15 | edm |
| tropical house | 14 | house |
| progressive house | 14 | house |
| trance | 12 | electronic |
| drum and bass | 11 | electronic |
| lo-fi hip hop | 11 | hip hop |
| uk garage | 11 | electronic |
| bass music | 10 | electronic |
| psy trance | 6 | trance |
| leftfield bass | 6 | electronic |
| future house | 6 | house |
| chillout | 6 | (root genre) |
| drill | 6 | hip hop |
| big room house | 5 | house |
| moombahton | 5 | electronic |
| jazz | 5 | (root genre) |
| afropop & afrobeats | 5 | (root genre) |
| nu disco | 4 | disco |
| neo soul | 4 | soul |
| dancehall | 4 | (root genre) |
| indie dance | 3 | electronic |
| slap house | 3 | house |
| drift phonk | 3 | hip hop |
| electro house | 3 | house |
| breakbeat | 3 | electronic |
| jersey club | 3 | electronic |
| afro house | 3 | house |
| boom bap | 7 | hip hop |
| heavy metal | 8 | rock |
| reggaeton | 6 | latin |

### 4.2 Instrument / Sound Source Tags

Tags identifying what instrument or sound source produced the sample.

**Drum components** (always co-occur with "drums"):

| Tag | Count | Oneshot/Loop |
|-----|-------|-------------|
| drums (parent) | 479 | 345 / 134 |
| snares | 158 | 138 / 20 |
| hats | 81 | 56 / 25 |
| kicks | 59 | 49 / 10 |
| claps | 49 | 47 / 2 |
| tops | 48 | 0 / 48 |
| cymbals | 40 | 35 / 5 |
| fills | 38 | 15 / 23 |
| percussion | 120 | 78 / 42 |
| crash | 19 | 19 / 0 |
| toms | 15 | 7 / 8 |
| open | 16 | 15 / 1 |
| closed | 29 | 29 / 0 |
| rims | 10 | 9 / 1 |
| rides | 5 | 5 / 0 |
| splash | 11 | 9 / 2 |
| shakers | 17 | 8 / 9 |
| snaps | 12 | 10 / 2 |
| rolls | 8 | 6 / 2 |
| sidestick | 6 | 6 / 0 |
| 808 | 15 | 15 / 0 |
| 909 | 4 | 4 / 0 |
| grooves | 22 | 0 / 22 |

Note: "open" and "closed" are modifiers for hi-hats, not standalone.

**Melodic / harmonic instruments:**

| Tag | Count | Oneshot/Loop |
|-----|-------|-------------|
| synth | 153 | 41 / 112 |
| bass | 44 | 30 / 14 |
| guitar | 26 | 3 / 23 |
| keys | 22 | 2 / 20 |
| piano | 11 | 0 / 11 |
| kalimba | 10 | 0 / 10 |
| bells | 11 | 6 / 5 |
| brass & woodwinds | 15 | 5 / 10 |
| trumpet | 7 | - |
| strings | 3 | - |
| harp | 1 | - |
| violin | 1 | - |
| flute | 1 | - |
| saxophone | 2 | - |
| trombone | 2 | - |
| electric piano | 4 | - |
| organ | 1 | - |
| clavinet | 1 | - |

**Vocal tags:**

| Tag | Count |
|-----|-------|
| vocals | 171 |
| male | 88 |
| female | 9 |
| adlib | 56 |
| choir | 12 |
| chants | 6 |
| hooks | 8 |
| phrases | 19 |
| spoken word | 4 |
| acapella | 2 |
| breath | 7 |
| shouts | 2 |
| whispers | 2 |

### 4.3 Musical Role / Function Tags

Tags describing what role a sound plays in a track.

| Tag | Count | Notes |
|-----|-------|-------|
| melody | 74 | always loops |
| chords | 56 | almost always loops (53/56) |
| pads | 14 | always loops |
| leads | 9 | - |
| arp | 22 | mostly loops (18/22) |
| stabs | 12 | mostly oneshots |
| plucks | 21 | mostly loops |
| sub | 6 | low bass |
| songstarters | 83 | pack-specific (droplets) |
| melodic stack | 83 | pack-specific (droplets) |

### 4.4 FX / Sound Design Tags

| Tag | Count | Notes |
|-----|-------|-------|
| fx | 208 | broad category |
| risers | 29 | transition effect |
| impacts | 24 | always oneshots |
| sweeps | 16 | always oneshots |
| textures | 62 | ambient layers |
| noise | 23 | - |
| drones | 6 | sustained |
| atmospheres | 11 | - |
| soundscapes | 7 | - |
| transitions | 8 | - |
| downers | 6 | opposite of risers |
| buildup | 4 | - |
| foley | 14 | real-world sounds |
| whoosh | 4 | - |

### 4.5 Sonic Character / Adjective Tags

Tags describing how a sound *sounds*, not what it is.

| Tag | Count |
|-----|-------|
| textures | 62 |
| retro | 34 |
| tonal | 32 |
| electric | 30 |
| noise | 23 |
| wet | 22 |
| glitch | 20 |
| pitched | 18 |
| lo-fi | 15 |
| dry | 15 |
| distorted | 13 |
| reverse | 12 |
| punchy | 7 |
| processed | 7 |
| metallic | 7 |
| layered | 5 |
| filtered | 5 |
| soft | 4 |
| granular | 4 |
| aggressive | 3 |
| hard | 3 |
| organic | 3 |
| modular | 3 |
| vintage | 2 |
| analog | 2 |
| 8-bit | 2 |
| bitcrushed | 1 |
| dark | 1 |
| bright | 1 |
| clean | 1 |
| dirty | 1 |

### 4.6 Era / Aesthetic Tags

| Tag | Count |
|-----|-------|
| retro | 34 |
| 80s | 15 |
| 70s | 3 |
| 90s | 1 |
| vintage | 2 |
| 8-bit | 2 |
| lo-fi | 15 |

### 4.7 Production Context Tags

Tags describing how/where the sound is used in production.

| Tag | Count | Notes |
|-----|-------|-------|
| chops | 50 | chopped/sliced samples |
| fills | 38 | drum fills |
| grooves | 22 | rhythmic patterns |
| songstarters | 83 | full musical ideas |
| melodic stack | 83 | layered melodic loops |
| live sounds | 56 | recorded (not synthesized) |
| drum machine | 5 | - |
| acoustic | 12 | - |
| field recordings | 2 | - |

### 4.8 Cultural / Regional Tags

| Tag | Count |
|-----|-------|
| african | 3 |
| latin | 2 |
| latin american | 5 |
| cuban | 1 |
| caribbean | 1 |
| senegalese | 2 |
| west african | 2 |
| south african | 1 |
| asian | 1 |
| afroswing | 1 |
| afro latin | 1 |

### 4.9 Pack-Specific / Artist Tags

Tags that are unique to a single pack or artist and function more like
branding than semantic descriptors.

| Tag | Count | Source |
|-----|-------|--------|
| botanica | 222 | "droplets, a demotapes moment" pack |
| kshmr | 40 | Sounds of KSHMR packs |
| medasin | 1 | Medasin pack |
| krane | 1 | KRANE pack |
| jnthn stein | 1 | - |

### 4.10 Cinematic / SFX Tags

Tags from cinematic/SFX packs that describe real-world sound sources.

| Tag | Count |
|-----|-------|
| cinematic | 105 |
| science fiction | 18 |
| video game | 16 |
| game audio | 9 |
| horror | 8 |
| water | 6 |
| machines and devices | 5 |
| asmr | 10 |
| body sounds | 3 |
| gun | 2 |
| warfare | 2 |
| household | 2 |
| telephone | 1 |
| cartoon | 1 |

---

## 5. Pack Skew Analysis

The dataset is heavily skewed by a few large packs:

| Pack | Genre | Samples | % of total |
|------|-------|---------|-----------|
| droplets, a demotapes moment | hyperpop | 222 | 20.0% |
| Cassette Tapes Goodie Bag Vol. 2 | pop | 215 | 19.4% |
| Oliver: Power Tools Sample Pack III | disco | 28 | 2.5% |
| City Of Synth - Retrowave | synthwave | 24 | 2.2% |
| Sounds of KSHMR Vol. 3 | edm | 21 | 1.9% |

The top 2 packs alone represent **39.4%** of all samples. This means:
- "botanica", "indie electronic", "melodic stack", and "songstarters" are
  essentially pack-local tags from the droplets pack
- "pop" is inflated by both Cassette Tapes (215 samples) and
  droplets (158 samples with "pop" tag)
- Classifier training on this data without pack-aware stratification would
  overfit to hyperpop/pop characteristics

---

## 6. Ambiguous and Overlapping Tags

Several tags have ambiguous or overlapping semantics that the hierarchy
must resolve:

### 6.1 Genre vs. Instrument Collision
- **drums** (479): Used both as genre tag (pack genre = "drums") and
  instrument category. The 18 samples in packs with genre="drums" need
  their pack_genre treated differently from the 479 samples tagged "drums"
  as an instrument.
- **vocals** (171): Both genre (pack genre = "vocals", 4 samples) and
  instrument. Same collision.
- **percussion** (120): Both genre (pack genre = "percussion", 3 samples)
  and instrument subcategory.
- **fx** (208): Both pack genre (4 samples) and sound design category.
- **live sounds** (56): Both pack genre (7 samples) and production
  context tag.

### 6.2 Modifier Tags Without a Parent
- **open** (16) and **closed** (29): Modifiers for hi-hats, but not
  explicitly linked to "hats". Without the co-occurrence of "hats", these
  are meaningless.
- **high** (8), **mid** (6), **low** (7): Register modifiers, but
  contextual (high hat? high synth? high frequency?).

### 6.3 Redundant Genre Granularity
Several genre pairs exist where one is a subset of the other, but both
are used as flat tags:
- house (81) + deep house (31) + tech house (20) + progressive house (14)
  + tropical house (14) + future house (6) + big room house (5) +
  slap house (3) + electro house (3) + afro house (3) + melodic house (2)
  + stutter house (1) + funky house (1) + bass house (2)
- trap (119) + trap edm (30)
- dubstep (15) + tearout dubstep (29)
- trance (12) + psy trance (6) + progressive trance (1)
- hip hop (104) + lo-fi hip hop (11) + boom bap (7)
- disco (63) + nu disco (4)
- soul (30) + neo soul (4) + future soul (3)

---

## 7. Oneshot vs. Loop Tag Patterns

Tags distribute very differently across sample types:

**Strongly oneshot tags** (>80% oneshot):
- snares (87%), kicks (83%), claps (96%), crash (100%), closed (100%),
  impacts (100%), open (94%), rims (90%), 808 (100%), 909 (100%),
  snaps (83%), sweeps (100%)

**Strongly loop tags** (>80% loop):
- songstarters (100%), melodic stack (100%), melody (100%), chops (100%),
  tops (100%), grooves (100%), piano (100%), kalimba (100%), pads (100%),
  keys (91%), phrases (100%), plucks (90%), chords (95%), guitar (88%),
  indie electronic (99%), arp (82%)

**Mixed tags** (roughly even):
- house (48%/52%), disco (51%/49%), soul (47%/53%), toms (47%/53%),
  deep house (55%/45%), fills (39%/61%), bells (55%/45%), shakers (47%/53%),
  acoustic (58%/42%), ambient (45%/55%)

This pattern is useful for classifier design: sample_type is itself an
informative feature for tag prediction, and certain tags are practically
deterministic given sample_type.

---

## 8. Proposed Tag Hierarchy

Based on the analysis above, the following hierarchy is proposed. Each
top-level category is a **dimension** (a sample can have tags from
multiple dimensions simultaneously). Within each dimension, the hierarchy
defines parent-child inheritance for filtering.

### Dimension 1: Genre

```
Genre
  +-- Electronic
  |     +-- House
  |     |     +-- Deep House
  |     |     +-- Tech House
  |     |     +-- Progressive House
  |     |     +-- Tropical House
  |     |     +-- Future House
  |     |     +-- Big Room House
  |     |     +-- Slap House
  |     |     +-- Electro House
  |     |     +-- Afro House
  |     |     +-- Melodic House
  |     |     +-- Stutter House
  |     |     +-- Bass House
  |     |     +-- Funky House
  |     +-- Techno
  |     |     +-- Melodic Techno
  |     +-- Trance
  |     |     +-- Psy Trance
  |     |     +-- Progressive Trance
  |     +-- Drum and Bass
  |     |     +-- Neurofunk
  |     |     +-- Jungle
  |     +-- Dubstep
  |     |     +-- Tearout Dubstep
  |     |     +-- Color Bass
  |     +-- EDM (broad/festival)
  |     +-- Future Bass
  |     +-- Hardstyle
  |     +-- UK Garage
  |     |     +-- Speed Garage
  |     +-- Bass Music
  |     |     +-- Leftfield Bass
  |     +-- Breakbeat
  |     |     +-- Breakcore
  |     +-- IDM
  |     +-- Electronica
  |     +-- Moombahton
  |     +-- Jersey Club
  |     +-- Indie Dance
  |     +-- Chiptune
  |     +-- Glitch Hop
  +-- Hip Hop
  |     +-- Trap
  |     |     +-- Trap EDM
  |     |     +-- Drill
  |     |     +-- UK Drill
  |     |     +-- Drift Phonk
  |     |     +-- Rage
  |     +-- Boom Bap
  |     +-- Lo-fi Hip Hop
  |     +-- G-Funk
  +-- Pop
  |     +-- Hyperpop
  |     +-- Synth-Pop
  |     +-- Indie Pop
  +-- R&B / Soul
  |     +-- RnB
  |     +-- Soul
  |     |     +-- Neo Soul
  |     |     +-- Future Soul
  |     +-- Gospel
  +-- Rock
  |     +-- Heavy Metal
  |     +-- Emo
  |     +-- Indie
  +-- Disco
  |     +-- Nu Disco
  +-- Funk
  +-- Jazz
  +-- Ambient / Downtempo
  |     +-- Ambient
  |     +-- Chillout
  |     +-- Downtempo
  +-- Synthwave
  |     +-- Vaporwave
  +-- Cinematic / Soundtrack
  |     +-- Science Fiction
  |     +-- Horror
  +-- Latin
  |     +-- Reggaeton
  |     +-- Cumbia
  |     +-- Latin American
  +-- African
  |     +-- Afropop & Afrobeats
  |     +-- Amapiano
  |     +-- Dancehall
  |     +-- Kompa
  |     +-- Senegalese
  +-- Game Audio
```

### Dimension 2: Instrument

```
Instrument
  +-- Drums / Percussion
  |     +-- Kick
  |     +-- Snare
  |     +-- Hi-Hat
  |     |     +-- Closed Hi-Hat
  |     |     +-- Open Hi-Hat
  |     +-- Clap
  |     +-- Cymbal
  |     |     +-- Crash
  |     |     +-- Ride
  |     |     +-- Splash
  |     |     +-- China
  |     +-- Tom
  |     +-- Rim / Sidestick
  |     +-- Percussion (hand/world)
  |     |     +-- Bongos
  |     |     +-- Djembe
  |     |     +-- Shaker
  |     |     +-- Tambourine
  |     |     +-- Cowbell
  |     |     +-- Woodblock
  |     |     +-- Timbales
  |     |     +-- Guiro
  |     |     +-- Rainstick
  |     +-- Snap
  |     +-- Drum Machine (808, 909)
  +-- Synth
  |     +-- Lead
  |     +-- Pad
  |     +-- Pluck
  |     +-- Stab
  |     +-- Arp
  +-- Bass
  |     +-- Sub Bass
  |     +-- 808 Bass
  +-- Keys / Piano
  |     +-- Piano
  |     +-- Electric Piano
  |     +-- Organ
  |     +-- Clavinet
  +-- Guitar
  |     +-- Electric Guitar
  |     +-- Acoustic Guitar
  +-- Strings
  |     +-- Violin
  |     +-- Harp
  +-- Brass / Woodwinds
  |     +-- Trumpet
  |     +-- Trombone
  |     +-- Saxophone
  |     +-- Flute
  |     +-- Horns (ensemble)
  +-- Vocals
  |     +-- Male Vocal
  |     +-- Female Vocal
  |     +-- Choir
  |     +-- Adlib
  |     +-- Chants
  |     +-- Spoken Word
  |     +-- Acapella
  +-- Bells / Mallet
  |     +-- Kalimba
  |     +-- Bells
  |     +-- Chimes
  |     +-- Mallets
  +-- World / Acoustic
```

### Dimension 3: Musical Role

```
Musical Role
  +-- Melody
  +-- Chords / Harmony
  +-- Bass Line
  +-- Rhythm / Groove
  |     +-- Tops
  |     +-- Groove Loop
  |     +-- Fill
  +-- Pad / Texture
  +-- Hook
  +-- Riff
  +-- Songstarter (full musical idea)
```

### Dimension 4: Sound Design / FX

```
Sound Design
  +-- FX
  |     +-- Riser
  |     +-- Impact
  |     +-- Sweep
  |     +-- Downer
  |     +-- Transition
  |     +-- Buildup
  |     +-- Whoosh
  +-- Texture / Atmosphere
  |     +-- Drone
  |     +-- Atmosphere
  |     +-- Soundscape
  |     +-- Noise
  +-- Foley / Field Recording
  |     +-- Water / Aquatic
  |     +-- Machinery
  |     +-- Household
  |     +-- Body Sounds
  |     +-- ASMR
```

### Dimension 5: Sonic Character (Adjectives)

```
Sonic Character
  +-- Processing
  |     +-- Wet
  |     +-- Dry
  |     +-- Distorted
  |     +-- Filtered
  |     +-- Reversed
  |     +-- Pitched
  |     +-- Processed
  |     +-- Layered
  |     +-- Sidechained
  |     +-- Gated
  |     +-- Bitcrushed
  |     +-- Granular
  +-- Timbre
  |     +-- Tonal
  |     +-- Noisy
  |     +-- Metallic
  |     +-- Glitchy
  |     +-- Electric
  |     +-- Organic
  |     +-- Lo-fi
  +-- Dynamics
  |     +-- Punchy
  |     +-- Soft
  |     +-- Aggressive
  |     +-- Hard
  +-- Brightness
  |     +-- Bright
  |     +-- Dark
  +-- Aesthetic / Era
        +-- Retro
        +-- Vintage
        +-- 80s
        +-- 70s
        +-- 90s
        +-- 8-bit
        +-- Analog
```

---

## 9. Implications for Multilabel Classifiers (Phase 5)

### 9.1 Label Space Design
The flat Splice tags should NOT be used as-is for classifier labels.
Instead, build separate classifier heads per dimension:

1. **Genre classifier** (multilabel): ~40 leaf-level genres. Use
   hierarchical loss so predicting "deep house" also satisfies "house"
   and "electronic".
2. **Instrument classifier** (multilabel): ~30 leaf-level instruments.
   Strong correlation with sample_type (oneshot vs loop) can be exploited
   as a feature.
3. **Sonic character classifier** (multilabel): ~20 adjective labels.
   These are the hardest -- subjective and sparse.
4. **Musical role classifier** (single-label or few-label): melody,
   chords, rhythm, pad, etc. Mostly deterministic from instrument +
   sample_type.

### 9.2 Data Challenges
- **Pack skew**: 2 packs = 39% of data. Training must stratify by pack
  or use pack-aware sampling to avoid overfitting.
- **Sparse labels**: 130+ tags appear fewer than 5 times. These should
  be mapped to their hierarchy parent rather than treated as individual
  classes.
- **Pack-specific tags**: "botanica", "melodic stack", "songstarters",
  "kshmr" are not generalizable labels. They should be excluded from
  classifier training or mapped to their semantic equivalent ("kshmr" ->
  exclude; "songstarters" -> Musical Role: Songstarter).
- **Genre on samples table**: The `genre` integer field on the samples
  table is unreliable (contains malformed strings like
  "genre: 80s files - audio: 434 type - audio: 24-bit 44.1-khz zip
  size: 50 mb info - key: no info - bpm: no"). Use pack_genre instead.
- **Missing BPM/key**: 51% of samples lack BPM, 60% lack key. These
  are exclusively oneshots, which is expected.

### 9.3 Hierarchy as Label Smoothing
The proposed hierarchy enables hierarchical label smoothing during
training: a sample tagged "tearout dubstep" also gets credit for
"dubstep" and "electronic". This:
- Increases effective training examples for parent categories
- Provides meaningful predictions even when the classifier is uncertain
  about leaf-level genres
- Matches user expectations (filtering by "house" should include
  "deep house" samples)

### 9.4 Recommended Minimum Counts for Training
Given 1,108 total samples and the need for train/val/test splits:
- Leaf-level labels with < 10 samples: merge into parent
- Leaf-level labels with 10-30 samples: trainable but expect lower
  per-class accuracy
- Leaf-level labels with 30+ samples: reliable training signal

This suggests collapsing rare house subgenres (stutter house, funky
house, bass house, etc.) into "house" for initial classifier training,
and only splitting them out as more data is collected.

---

## 10. Recommended Next Steps

1. **Define the hierarchy in code** as a tree data structure (JSON or
   Python dataclass) that maps each raw Splice tag to its dimension +
   hierarchy path.
2. **Build a tag normalization layer** that runs during ingest: raw
   Splice tags are mapped to canonical hierarchy nodes, with unmappable
   tags logged for manual review.
3. **Design the filter UI** around the 5 dimensions: genre tree, instrument
   tree, musical role, FX type, and sonic character can be independent
   faceted filter panels.
4. **Stratify classifier training** by pack to avoid the hyperpop/pop
   data skew dominating learned representations.
5. **Collect more data** in underrepresented genres (jazz, rock, ambient,
   Latin, African) to balance the classifier training set.
