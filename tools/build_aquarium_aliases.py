#!/usr/bin/env python3
"""Build data/aquarium-aliases.json from Wikipedia's freshwater & marine
aquarium fish species lists (CC BY-SA 4.0) plus curated aquarium & group aliases.

Resolves taxa strictly against data/fish.json without modifying data/fish.json.
"""
import argparse
import hashlib
import json
import re
import unicodedata
import urllib.request
from collections import defaultdict
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WIKI_PAGES = [
    ("List_of_freshwater_aquarium_fish_species", "https://en.wikipedia.org/wiki/List_of_freshwater_aquarium_fish_species"),
    ("List_of_marine_aquarium_fish_species", "https://en.wikipedia.org/wiki/List_of_marine_aquarium_fish_species"),
]
WIKI_URL = "https://en.wikipedia.org/wiki/List_of_freshwater_aquarium_fish_species"


def wiki_api_url(title):
    return (
        "https://en.wikipedia.org/w/api.php"
        f"?action=parse&page={title}&prop=text&format=json&redirects=1"
    )

# Curated everyday aquarium trade & higher-rank group aliases (priority = 2).
# Format: (scientific_name, expected_rank, common_label)
CURATED_ALIASES = [
    # Iconic aquarium species
    ("Carassius auratus", "species", "Goldfish"),
    ("Poecilia reticulata", "species", "Guppy"),
    ("Poecilia wingei", "species", "Endler's livebearer"),
    ("Betta splendens", "species", "Betta"),
    ("Betta splendens", "species", "Siamese fighting fish"),
    ("Paracheirodon innesi", "species", "Neon tetra"),
    ("Paracheirodon axelrodi", "species", "Cardinal tetra"),
    ("Paracheirodon simulans", "species", "Green neon tetra"),
    ("Mikrogeophagus ramirezi", "species", "German blue ram"),
    ("Mikrogeophagus ramirezi", "species", "Blue ram"),
    ("Mikrogeophagus ramirezi", "species", "Ram cichlid"),
    ("Mikrogeophagus altispinosus", "species", "Bolivian ram"),
    ("Pelvicachromis pulcher", "species", "Kribensis"),
    ("Pelvicachromis pulcher", "species", "Krib"),
    ("Astronotus ocellatus", "species", "Oscar"),
    ("Poecilia sphenops", "species", "Molly"),
    ("Poecilia latipinna", "species", "Molly"),
    ("Poecilia velifera", "species", "Molly"),
    ("Poecilia latipinna", "species", "Sailfin molly"),
    ("Xiphophorus maculatus", "species", "Platy"),
    ("Xiphophorus variatus", "species", "Platy"),
    ("Xiphophorus hellerii", "species", "Swordtail"),
    ("Xiphophorus hellerii", "species", "Green swordtail"),
    ("Ancistrus cirrhosus", "species", "Bristlenose pleco"),
    ("Ancistrus", "genus", "Bristlenose"),
    ("Ancistrus", "genus", "Bristlenose pleco"),
    ("Trigonostigma heteromorpha", "species", "Harlequin rasbora"),
    ("Epalzeorhynchos bicolor", "species", "Red-tailed shark"),
    ("Epalzeorhynchos bicolor", "species", "Redtail shark"),
    ("Pterophyllum scalare", "species", "Angelfish"),
    ("Pterophyllum scalare", "species", "Freshwater angelfish"),
    ("Danio rerio", "species", "Zebra danio"),
    ("Danio rerio", "species", "Zebrafish"),
    ("Puntigrus tetrazona", "species", "Tiger barb"),
    ("Puntius titteya", "species", "Cherry barb"),
    ("Pangio kuhlii", "species", "Kuhli loach"),
    ("Trichogaster lalius", "species", "Dwarf gourami"),
    ("Trichopodus leerii", "species", "Pearl gourami"),
    ("Trichogaster chuna", "species", "Honey gourami"),
    ("Macropodus opercularis", "species", "Paradise fish"),
    ("Hemigrammus rhodostomus", "species", "Rummy-nose tetra"),
    ("Petitella bleheri", "species", "Rummy-nose tetra"),
    ("Gymnocorymbus ternetzi", "species", "Black skirt tetra"),
    ("Hyphessobrycon flammeus", "species", "Flame tetra"),
    ("Hyphessobrycon herbertaxelrodi", "species", "Black neon tetra"),
    ("Pristella maxillaris", "species", "X-ray tetra"),
    ("Hypancistrus zebra", "species", "Zebra pleco"),
    ("Otocinclus vittatus", "species", "Otocinclus"),
    ("Otocinclus", "genus", "Oto catfish"),
    ("Chromobotia macracanthus", "species", "Clown loach"),
    ("Balantiocheilos melanopterus", "species", "Bala shark"),
    ("Crossocheilus oblongus", "species", "Siamese algae eater"),
    ("Gyrinocheilus aymonieri", "species", "Chinese algae eater"),
    ("Apistogramma cacatuoides", "species", "Cockatoo dwarf cichlid"),
    ("Aphyosemion australe", "species", "Lyretail killifish"),
    ("Aphyosemion australe", "species", "Cape Lopez lyretail"),
    ("Fundulopanchax gardneri", "species", "Gardner's killifish"),
    ("Fundulopanchax gardneri", "species", "Steel-blue killifish"),
    ("Nothobranchius rachovii", "species", "Bluefin notho"),
    ("Epiplatys annulatus", "species", "Clown killifish"),
    ("Pachypanchax playfairii", "species", "Golden wonder killifish"),
    ("Aplocheilus lineatus", "species", "Golden wonder killifish"),
    ("Cyprinus carpio", "species", "Koi"),
    ("Symphysodon aequifasciatus", "species", "Blue discus"),
    ("Symphysodon discus", "species", "Heckel discus"),
    ("Botia lohachata", "species", "Yo-yo loach"),
    ("Corydoras panda", "species", "Panda cory"),
    ("Corydoras paleatus", "species", "Peppered cory"),
    ("Corydoras aeneus", "species", "Bronze cory"),
    ("Corydoras pygmaeus", "species", "Pygmy cory"),
    ("Corydoras sterbai", "species", "Sterba's cory"),
    # Iconic reef aquarium species often looked up alongside hobby species
    ("Amphiprion ocellaris", "species", "Ocellaris clownfish"),
    ("Amphiprion percula", "species", "Clownfish"),
    ("Paracanthurus hepatus", "species", "Regal blue tang"),
    ("Zebrasoma flavescens", "species", "Yellow tang"),
    # Higher-rank aquarium & fish groups
    ("Amphiprion", "genus", "Clownfish"),
    ("Corydoras", "genus", "Cory"),
    ("Corydoras", "genus", "Corydoras"),
    ("Symphysodon", "genus", "Discus"),
    ("Pterophyllum", "genus", "Angelfish"),
    ("Apistogramma", "genus", "Apisto"),
    ("Betta", "genus", "Betta"),
    ("Danio", "genus", "Danio"),
    ("Rasbora", "genus", "Rasbora"),
    ("Cyprinodontiformes", "order", "Killifish"),
    ("Loricariidae", "family", "Pleco"),
    ("Osphronemidae", "family", "Gourami"),
    ("Melanotaeniidae", "family", "Rainbowfish"),
    ("Cichlidae", "family", "Cichlid"),
    ("Characidae", "family", "Tetra"),
    ("Cobitidae", "family", "Loach"),
    ("Tetraodontidae", "family", "Pufferfish"),
    ("Syngnathidae", "family", "Seahorse"),
    # US TFH freshwater staples
    ("Erpetoichthys calabaricus", "species", "Ropefish"),
    ("Erpetoichthys calabaricus", "species", "Reedfish"),
    ("Danio margaritatus", "species", "Galaxy rasbora"),
    ("Danio margaritatus", "species", "Celestial pearl danio"),
    ("Labidochromis caeruleus", "species", "Yellow lab"),
    ("Labidochromis caeruleus", "species", "Electric yellow cichlid"),
    ("Andinoacara pulcher", "species", "Electric blue acara"),
    ("Andinoacara pulcher", "species", "Blue acara"),
    ("Kryptopterus vitreolus", "species", "Glass catfish"),
    ("Melanotaenia boesemani", "species", "Boesemani rainbowfish"),
    ("Melanotaenia boesemani", "species", "Boeseman's rainbowfish"),
    ("Boraras brigittae", "species", "Chili rasbora"),
    ("Hyphessobrycon amandae", "species", "Ember tetra"),
    ("Rocio octofasciata", "species", "Jack Dempsey"),
    ("Apteronotus albifrons", "species", "Black ghost knifefish"),
    ("Dichotomyctere ocellatus", "species", "Figure 8 puffer"),
    # US TFH marine / reef staples
    ("Nemateleotris magnifica", "species", "Firefish"),
    ("Nemateleotris magnifica", "species", "Firefish goby"),
    ("Nemateleotris decora", "species", "Purple firefish"),
    ("Synchiropus splendidus", "species", "Mandarin dragonet"),
    ("Synchiropus splendidus", "species", "Mandarinfish"),
    ("Synchiropus splendidus", "species", "Mandarin fish"),
    ("Synchiropus splendidus", "species", "Mandarin goby"),
    ("Pterapogon kauderni", "species", "Banggai cardinalfish"),
    ("Sphaeramia nematoptera", "species", "Pajama cardinalfish"),
    ("Gramma loreto", "species", "Royal gramma"),
    ("Amphiprion biaculeatus", "species", "Maroon clownfish"),
    ("Centropyge loriculus", "species", "Flame angelfish"),
    ("Centropyge bispinosa", "species", "Coral beauty"),
    ("Paracanthurus hepatus", "species", "Hippo tang"),
    ("Paracanthurus hepatus", "species", "Blue tang"),
    ("Pseudocheilinus hexataenia", "species", "Six line wrasse"),
    ("Chromis viridis", "species", "Blue-green chromis"),
    ("Chelmon rostratus", "species", "Copperband butterflyfish"),
    ("Pterois volitans", "species", "Lionfish"),
    ("Pterois volitans", "species", "Red lionfish"),
    ("Calloplesiops altivelis", "species", "Marine betta"),
    # Florida & SE/Appalachian NANFA native fishes
    ("Elassoma okefenokee", "species", "Okefenokee pygmy sunfish"),
    ("Elassoma gilberti", "species", "Gulf Coast pygmy sunfish"),
    ("Elassoma boehlkei", "species", "Carolina pygmy sunfish"),
    ("Elassomatidae", "family", "Pygmy sunfish"),
    ("Jordanella floridae", "species", "Florida flagfish"),
    ("Leptolucania ommata", "species", "Pygmy killifish"),
    ("Enneacanthus gloriosus", "species", "Bluespotted sunfish"),
    ("Enneacanthus obesus", "species", "Banded sunfish"),
    ("Aphredoderus sayanus", "species", "Pirate perch"),
    ("Pteronotropis hypselopterus", "species", "Sailfin shiner"),
    ("Pteronotropis metallicus", "species", "Metallic shiner"),
    ("Notropis lutipinnis", "species", "Yellowfin shiner"),
    ("Cyprinella caerulea", "species", "Blue shiner"),
    ("Chrosomus erythrogaster", "species", "Southern redbelly dace"),
    ("Etheostoma fusiforme", "species", "Swamp darter"),
    ("Etheostoma edwini", "species", "Brown darter"),
    ("Etheostoma okaloosae", "species", "Okaloosa darter"),
    ("Etheostoma zonale", "species", "Banded darter"),
    ("Noturus gyrinus", "species", "Tadpole madtom"),
    ("Noturus miurus", "species", "Brindled madtom"),
    ("Noturus baileyi", "species", "Smoky madtom"),
    ("Fundulus catenatus", "species", "Northern studfish"),
    ("Fundulus olivaceus", "species", "Blackspotted topminnow"),
    ("Etheostoma", "genus", "Darter"),
    ("Noturus", "genus", "Madtom"),
    # Beginner aquarium & high school / AP Biology staples
    ("Betta splendens", "species", "Betta fish"),
    ("Corydoras", "genus", "Cory catfish"),
    ("Corydoras", "genus", "Cory cat"),
    ("Carassius auratus", "species", "Fancy goldfish"),
    ("Danio rerio", "species", "GloFish"),
    ("Gymnocorymbus ternetzi", "species", "GloFish"),
    ("Astyanax mexicanus", "species", "Blind cavefish"),
    ("Astyanax mexicanus", "species", "Mexican tetra"),
    ("Cyprinodon diabolis", "species", "Devils Hole pupfish"),
    ("Cyprinodon diabolis", "species", "Devil's Hole pupfish"),
    ("Squalus acanthias", "species", "Dogfish shark"),
    ("Gasterosteus aculeatus", "species", "Stickleback"),
    ("Gasterosteus aculeatus", "species", "Three-spined stickleback"),
    ("Perciformes", "order", "Scorpaeniformes"),
    ("Syngnathiformes", "order", "Gasterosteiformes"),
]

# Everyday hobbyist & killifish vernaculars for French (fr), German (de),
# Spanish (es), and Portuguese (pt) users. Stored with [tid, label, 2, lang]
# so Quick Lookup searches all languages while Matches subtitles match UI lang.
MULTILINGUAL_ALIASES = [
    # French (KCF + aquarium hobby)
    ("Aphyosemion australe", "species", "Cap Lopez", "fr"),
    ("Aphyosemion australe", "species", "Queue de lyre", "fr"),
    ("Carassius auratus", "species", "Poisson rouge", "fr"),
    ("Betta splendens", "species", "Combattant", "fr"),
    ("Paracheirodon innesi", "species", "Néon bleu", "fr"),
    ("Paracheirodon axelrodi", "species", "Cardinalis", "fr"),
    ("Amphiprion ocellaris", "species", "Poisson-clown", "fr"),
    ("Amphiprion", "genus", "Poisson-clown", "fr"),
    ("Pterophyllum scalare", "species", "Scalaire", "fr"),
    ("Epiplatys annulatus", "species", "Epiplatys clown", "fr"),
    ("Cyprinodontiformes", "order", "Killi", "fr"),
    # German (DKG + aquarium hobby)
    ("Aphyosemion australe", "species", "Kap Lopez", "de"),
    ("Aphyosemion", "genus", "Prachtkärpfling", "de"),
    ("Epiplatys", "genus", "Hechtling", "de"),
    ("Aplocheilus", "genus", "Hechtling", "de"),
    ("Epiplatys annulatus", "species", "Ringelhechtling", "de"),
    ("Cyprinodontiformes", "order", "Killifisch", "de"),
    ("Carassius auratus", "species", "Goldfisch", "de"),
    ("Betta splendens", "species", "Kampffisch", "de"),
    ("Paracheirodon innesi", "species", "Neonsalmler", "de"),
    ("Amphiprion ocellaris", "species", "Clownfisch", "de"),
    ("Amphiprion", "genus", "Clownfisch", "de"),
    ("Pterophyllum scalare", "species", "Skalar", "de"),
    ("Symphysodon", "genus", "Diskus", "de"),
    ("Xiphophorus hellerii", "species", "Schwertträger", "de"),
    ("Ancistrus", "genus", "Antennenwels", "de"),
    ("Corydoras", "genus", "Panzerwels", "de"),
    # German (DATZ + European freshwater)
    ("Esox lucius", "species", "Hecht", "de"),
    ("Hypancistrus zebra", "species", "Zebraharnischwels", "de"),
    ("Paracheirodon axelrodi", "species", "Roter Neon", "de"),
    ("Mikrogeophagus ramirezi", "species", "Schmetterlingsbuntbarsch", "de"),
    ("Corydoras aeneus", "species", "Metallpanzerwels", "de"),
    ("Hoplisoma paleatum", "species", "Marmorierter Panzerwels", "de"),
    ("Corydoras panda", "species", "Pandapanzerwels", "de"),
    ("Corydoras sterbai", "species", "Sterbas Panzerwels", "de"),
    ("Corydoras pygmaeus", "species", "Zwergpanzerwels", "de"),
    ("Chromobotia macracanthus", "species", "Prachtschmerle", "de"),
    ("Tanichthys albonubes", "species", "Kardinalfisch", "de"),
    ("Perca fluviatilis", "species", "Flussbarsch", "de"),
    ("Cyprinus carpio", "species", "Karpfen", "de"),
    ("Oncorhynchus mykiss", "species", "Regenbogenforelle", "de"),
    ("Salmo trutta", "species", "Bachforelle", "de"),
    ("Pterophyllum altum", "species", "Altum-Skalar", "de"),
    ("Symphysodon aequifasciatus", "species", "Diskus", "de"),
    ("Ancistrus cirrhosus", "species", "Antennenwels", "de"),
    ("Trigonostigma heteromorpha", "species", "Keilfleckbärbling", "de"),
    ("Puntigrus tetrazona", "species", "Sumatrabarbe", "de"),
    ("Trichogaster lalius", "species", "Zwergfadenfisch", "de"),
    ("Carinotetraodon travancoricus", "species", "Zwergkugelfisch", "de"),
    ("Sewellia lineolata", "species", "Prachtflossensauger", "de"),
    ("Sewellia lineolata", "species", "Flossensauger", "de"),
    ("Tinca tinca", "species", "Schleie", "de"),
    ("Silurus glanis", "species", "Wels", "de"),
    # DATZ L-numbers (Quick Lookup only; skipped in passive page scans)
    ("Hypancistrus zebra", "species", "L046", "code"),
    ("Hypancistrus zebra", "species", "L098", "code"),
    ("Baryancistrus xanthellus", "species", "L018", "code"),
    ("Baryancistrus xanthellus", "species", "L081", "code"),
    ("Baryancistrus xanthellus", "species", "L177", "code"),
    ("Scobinancistrus aureatus", "species", "L014", "code"),
    ("Peckoltia vittata", "species", "L015", "code"),
    ("Pseudacanthicus pitanga", "species", "L024", "code"),
    ("Pseudacanthicus pirarara", "species", "L025", "code"),
    ("Hemiancistrus subviridis", "species", "L128", "code"),
    ("Hemiancistrus subviridis", "species", "L200", "code"),
    ("Baryancistrus demantoides", "species", "L200", "code"),
    ("Peckoltia compta", "species", "L134", "code"),
    ("Dekeyseria brachyura", "species", "L168", "code"),
    ("Ancistrus dolichopterus", "species", "L183", "code"),
    ("Panaque nigrolineatus", "species", "L190", "code"),
    ("Panaque armbrusteri", "species", "L191", "code"),
    ("Hypancistrus inspector", "species", "L201", "code"),
    ("Panaqolus albivermis", "species", "L204", "code"),
    ("Baryancistrus beggini", "species", "L239", "code"),
    ("Hypancistrus debilittera", "species", "L260", "code"),
    ("Leporacanthicus joselimai", "species", "L264", "code"),
    # Spanish (SEK + aquarium hobby)
    ("Apricaphanius iberus", "species", "Fartet", "es"),
    ("Valencia hispanica", "species", "Samaruc", "es"),
    ("Aphyosemion australe", "species", "Pez lira", "es"),
    ("Carassius auratus", "species", "Pez dorado", "es"),
    ("Amphiprion ocellaris", "species", "Pez payaso", "es"),
    ("Amphiprion", "genus", "Pez payaso", "es"),
    ("Betta splendens", "species", "Pez luchador", "es"),
    ("Paracheirodon innesi", "species", "Tetra neón", "es"),
    ("Pterophyllum scalare", "species", "Pez ángel", "es"),
    ("Symphysodon", "genus", "Pez disco", "es"),
    ("Xiphophorus hellerii", "species", "Pez espada", "es"),
    ("Cyprinodontiformes", "order", "Killi", "es"),
    # Portuguese (APK + Brazilian/Portuguese hobby)
    ("Carassius auratus", "species", "Kinguio", "pt"),
    ("Carassius auratus", "species", "Peixinho dourado", "pt"),
    ("Poecilia reticulata", "species", "Lebiste", "pt"),
    ("Amphiprion ocellaris", "species", "Peixe-palhaço", "pt"),
    ("Amphiprion", "genus", "Peixe-palhaço", "pt"),
    ("Rivulidae", "family", "Peixe anual", "pt"),
    ("Symphysodon", "genus", "Acará-disco", "pt"),
    ("Pterophyllum scalare", "species", "Acará-bandeira", "pt"),
    ("Paracheirodon innesi", "species", "Tetra neon", "pt"),
    ("Xiphophorus hellerii", "species", "Espadinha", "pt"),
    ("Xiphophorus maculatus", "species", "Plati", "pt"),
    # Brazilian Amazon / Pantanal / Cerrado regional & ICMBio conservation names
    ("Cichla ocellaris", "species", "Tucunaré", "pt"),
    ("Cichla temensis", "species", "Tucunaré", "pt"),
    ("Cichla temensis", "species", "Tucunaré-açu", "pt"),
    ("Cichla piquiti", "species", "Tucunaré-azul", "pt"),
    ("Cichla kelberi", "species", "Tucunaré-amarelo", "pt"),
    ("Arapaima gigas", "species", "Pirarucu", "pt"),
    ("Hypancistrus zebra", "species", "Cascudo-zebra", "pt"),
    ("Hypancistrus zebra", "species", "Cascudo zebra", "pt"),
    ("Loricariidae", "family", "Cascudo", "pt"),
    ("Brycon amazonicus", "species", "Matrinxã", "pt"),
    ("Colossoma macropomum", "species", "Tambaqui", "pt"),
    ("Piaractus mesopotamicus", "species", "Pacu", "pt"),
    ("Piaractus brachypomus", "species", "Pirapitinga", "pt"),
    ("Salminus brasiliensis", "species", "Dourado", "pt"),
    ("Pseudoplatystoma corruscans", "species", "Pintado", "pt"),
    ("Pseudoplatystoma corruscans", "species", "Surubim", "pt"),
    ("Pseudoplatystoma reticulatum", "species", "Cachara", "pt"),
    ("Zungaro jahu", "species", "Jaú", "pt"),
    ("Brachyplatystoma vaillantii", "species", "Piramutaba", "pt"),
    ("Brachyplatystoma filamentosum", "species", "Piraíba", "pt"),
    ("Brachyplatystoma rousseauxii", "species", "Dourada", "pt"),
    ("Pygocentrus nattereri", "species", "Piranha vermelha", "pt"),
    ("Hoplias malabaricus", "species", "Traíra", "pt"),
    ("Prochilodus lineatus", "species", "Curimbatá", "pt"),
    ("Prochilodus argenteus", "species", "Curimatã-pacu", "pt"),
    ("Osteoglossum bicirrhosum", "species", "Aruanã", "pt"),
    ("Paracheirodon axelrodi", "species", "Néon cardinal", "pt"),
    ("Potamotrygonidae", "family", "Arraia de água doce", "pt"),
    ("Potamotrygon", "genus", "Arraia", "pt"),
    ("Potamotrygon motoro", "species", "Arraia motoro", "pt"),
    ("Potamotrygon leopoldi", "species", "Arraia de fogo", "pt"),
    ("Electrophorus electricus", "species", "Poraquê", "pt"),
    ("Electrophorus electricus", "species", "Peixe-elétrico", "pt"),
    ("Brycon orbignyanus", "species", "Piracanjuba", "pt"),
    ("Brycon hilarii", "species", "Piraputanga", "pt"),
    ("Lophiosilurus alexandri", "species", "Pacamã", "pt"),
    ("Conorhynchos conirostris", "species", "Pirá", "pt"),
    ("Astronotus ocellatus", "species", "Acará-açu", "pt"),
    ("Astronotus ocellatus", "species", "Apaiari", "pt"),
    ("Symphysodon discus", "species", "Acará-disco", "pt"),
    ("Astyanax", "genus", "Lambari", "pt"),
    ("Psalidodon fasciatus", "species", "Lambari", "pt"),
    ("Vandellia cirrhosa", "species", "Candiru", "pt"),
    # Vietnamese (Mekong Delta & SE Asian fisheries)
    ("Pangasianodon hypophthalmus", "species", "Cá tra", "vi"),
    ("Pangasius bocourti", "species", "Cá basa", "vi"),
    ("Pangasianodon gigas", "species", "Cá tra dầu", "vi"),
    ("Pangasius krempfi", "species", "Cá bông lau", "vi"),
    ("Catlocarpio siamensis", "species", "Cá hô", "vi"),
    ("Probarbus jullieni", "species", "Cá trà sóc", "vi"),
    ("Henicorhynchus siamensis", "species", "Cá linh", "vi"),
    ("Channa striata", "species", "Cá lóc", "vi"),
    ("Anabas testudineus", "species", "Cá rô đồng", "vi"),
    ("Urogymnus polylepis", "species", "Cá đuối nước ngọt khổng lồ", "vi"),
    ("Chitala blanci", "species", "Cá còm", "vi"),
    ("Wallago attu", "species", "Cá leo", "vi"),
]

# Well-known English freshwater & marine game fish missing from FishBase 1010.
GAME_FISH_ALIASES = [
    ("Salmo trutta", "species", "Brown trout"),
    ("Salminus brasiliensis", "species", "Golden dorado"),
    ("Pangasianodon gigas", "species", "Mekong giant catfish"),
    ("Clarias gariepinus", "species", "African sharptooth catfish"),
    ("Tor putitora", "species", "Golden mahseer"),
    ("Squalius cephalus", "species", "Common chub"),
    ("Macquaria ambigua", "species", "Golden perch"),
    ("Pomoxis annularis", "species", "White crappie"),
    ("Lepomis microlophus", "species", "Redear sunfish"),
    ("Lepomis gulosus", "species", "Warmouth"),
    ("Salvelinus malma", "species", "Dolly Varden trout"),
    ("Catlocarpio siamensis", "species", "Giant barb"),
    ("Arapaima gigas", "species", "Arapaima"),
    ("Channa striata", "species", "Common snakehead"),
    ("Channa marulius", "species", "Bullseye snakehead"),
    ("Hucho taimen", "species", "Siberian taimen"),
    ("Oncorhynchus clarkii", "species", "Cutthroat trout"),
    ("Esox reicherti", "species", "Amur pike"),
    ("Silurus asotus", "species", "Amur catfish"),
    ("Hepsetus odoe", "species", "African pike"),
    ("Bagarius yarrelli", "species", "Goonch catfish"),
    ("Siniperca chuatsi", "species", "Mandarin fish"),
    ("Megalops atlanticus", "species", "Atlantic tarpon"),
    ("Epinephelus itajara", "species", "Atlantic goliath grouper"),
    ("Istiophorus platypterus", "species", "Pacific sailfish"),
    ("Istiophorus albicans", "species", "Atlantic sailfish"),
    ("Kajikia albida", "species", "White marlin"),
    ("Lutjanus griseus", "species", "Mangrove snapper"),
    ("Seriola lalandi", "species", "California yellowtail"),
    ("Platycephalus fuscus", "species", "Dusky flathead"),
    ("Pollachius pollachius", "species", "European pollock"),
    ("Centropomus parallelus", "species", "Fat snook"),
    ("Centropomus viridis", "species", "Pacific snook"),
    ("Sphyraena afra", "species", "Guinean barracuda"),
    # Florida & US angler common names
    ("Micropterus floridanus", "species", "Florida bass"),
    ("Micropterus floridanus", "species", "Florida largemouth bass"),
    ("Lepomis microlophus", "species", "Shellcracker"),
    ("Cynoscion nebulosus", "species", "Speckled trout"),
    ("Cynoscion nebulosus", "species", "Speck"),
    ("Pomoxis nigromaculatus", "species", "Speck"),
    ("Esox masquinongy", "species", "Muskie"),
    ("Sciaenops ocellatus", "species", "Redfish"),
    ("Centropomus undecimalis", "species", "Snook"),
    ("Cichla ocellaris", "species", "Peacock bass"),
    ("Amia calva", "species", "Mudfish"),
    ("Lepomis", "genus", "Bream"),
    # Mekong & SE Asian fisheries common names
    ("Catlocarpio siamensis", "species", "Siamese giant carp"),
    ("Pangasianodon hypophthalmus", "species", "Tra catfish"),
    ("Pangasianodon hypophthalmus", "species", "Iridescent shark catfish"),
    ("Pangasius bocourti", "species", "Basa"),
    ("Pangasius bocourti", "species", "Basa catfish"),
    ("Urogymnus polylepis", "species", "Giant freshwater stingray"),
    ("Aaptosyax grypus", "species", "Giant salmon carp"),
    ("Henicorhynchus siamensis", "species", "Siamese mud carp"),
    ("Datnioides undecimradiatus", "species", "Mekong tiger perch"),
    ("Osphronemus exodon", "species", "Elephant ear gourami"),
    ("Tor tambroides", "species", "Thai mahseer"),
    ("Tor tambroides", "species", "Malayan mahseer"),
    ("Neolissochilus stracheyi", "species", "Copper mahseer"),
    ("Yasuhikotakia modesta", "species", "Blue botia"),
    ("Channa striata", "species", "Striped snakehead"),
    ("Anabas testudineus", "species", "Climbing perch"),
]


def norm(text):
    return unicodedata.normalize("NFC", " ".join(str(text or "").split())).casefold()


class WikiTableParser(HTMLParser):
    """Extract (common_text, sci_italics, sci_text) rows from Wikipedia wikitables."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.tables = []
        self._table_depth = 0
        self._in_tr = False
        self._in_cell = False
        self._cell_tag = ""
        self._in_sup = 0
        self._in_i = 0
        self._row = []
        self._spans = {}  # col_idx -> (remaining_rows, cell_data)
        self._col_cursor = 0
        self._cell_parts = []
        self._italic_parts = []
        self._italic_buf = []
        self._cur_attrs = {}

    def _consume_spans(self):
        while self._col_cursor in self._spans:
            rem, data = self._spans[self._col_cursor]
            self._row.append(data)
            if rem <= 1:
                del self._spans[self._col_cursor]
            else:
                self._spans[self._col_cursor] = (rem - 1, data)
            self._col_cursor += 1

    def handle_starttag(self, tag, attrs):
        attr_map = dict(attrs)
        if tag == "table":
            if self._table_depth == 0:
                self._table_depth = 1
                self.tables.append([])
                self._spans.clear()
            elif self._table_depth > 0:
                self._table_depth += 1
            return
        if self._table_depth != 1:
            return
        if tag == "tr":
            self._in_tr = True
            self._row = []
            self._col_cursor = 0
        elif self._in_tr and tag in ("td", "th"):
            self._consume_spans()
            self._in_cell = True
            self._cell_tag = tag
            self._cur_attrs = attr_map
            self._cell_parts = []
            self._italic_parts = []
            self._italic_buf = []
            self._in_sup = 0
            self._in_i = 0
        elif self._in_cell:
            if tag in ("sup",):
                self._in_sup += 1
            elif tag in ("br", "p", "div", "li"):
                self._cell_parts.append("\n")
            elif tag in ("i", "em"):
                self._in_i += 1
                self._italic_buf = []

    def handle_endtag(self, tag):
        if tag == "table" and self._table_depth > 0:
            self._table_depth -= 1
            return
        if self._table_depth != 1:
            return
        if tag == "tr" and self._in_tr:
            self._consume_spans()
            if self._row:
                self.tables[-1].append(self._row)
            self._in_tr = False
        elif self._in_cell and tag == self._cell_tag:
            text = "".join(self._cell_parts).strip()
            italics = [x.strip() for x in self._italic_parts if x.strip()]
            cell = (self._cell_tag, text, italics)
            try:
                rowspan = max(1, int(self._cur_attrs.get("rowspan") or 1))
            except ValueError:
                rowspan = 1
            try:
                colspan = max(1, int(self._cur_attrs.get("colspan") or 1))
            except ValueError:
                colspan = 1
            for offset in range(colspan):
                self._row.append(cell)
                if rowspan > 1:
                    self._spans[self._col_cursor + offset] = (rowspan - 1, cell)
            self._col_cursor += colspan
            self._in_cell = False
        elif self._in_cell:
            if tag == "sup" and self._in_sup > 0:
                self._in_sup -= 1
            elif tag in ("p", "div", "li"):
                self._cell_parts.append("\n")
            elif tag in ("i", "em") and self._in_i > 0:
                self._in_i -= 1
                if self._in_i == 0:
                    joined = " ".join("".join(self._italic_buf).split()).strip()
                    if joined:
                        self._italic_parts.append(joined)
                    self._italic_buf = []

    def handle_data(self, data):
        if self._table_depth != 1 or not self._in_cell or self._in_sup > 0:
            return
        self._cell_parts.append(data)
        if self._in_i > 0:
            self._italic_buf.append(data)


GENERIC_SINGLE_WORD_BLOCKLIST = {"regal", "aurora", "corydoras", "ocellaris"}


def sanitize_scraped_label(label):
    """Drop broken Wikipedia fragments/typos and normalize common misspellings."""
    text = " ".join(str(label or "").split()).strip()
    if not text or "(" in text or ")" in text:
        return None
    low = text.casefold()
    if low == "dogfish prientalis" or low in GENERIC_SINGLE_WORD_BLOCKLIST:
        return None
    text = re.sub(r"\bCichild\b", "Cichlid", text)
    text = re.sub(r"\bcichild\b", "cichlid", text, flags=re.I)
    text = re.sub(r"\bichlid\b", "cichlid", text, flags=re.I)
    if low == "marine beta":
        text = "Marine betta"
    return text


def split_common_names(raw_text):
    out = []
    # Split lines first, then commas/semicolons/slashes when clearly listing alternatives.
    for line in str(raw_text or "").splitlines():
        line = re.sub(r"\[[^\]]*\]", "", line).strip()
        if not line:
            continue
        # Extract parenthetical alternative if short & non-explanatory (e.g. "Blue ram (German blue ram)")
        # while stripping verbose explanations like "(often sold as ...)" later.
        for chunk in re.split(r"[;,/]+", line):
            item = " ".join(chunk.split()).strip(" -–—•·.")
            if not item:
                continue
            item = re.sub(r"\s*\([^)]{0,60}\)\s*$", "", item).strip()
            # Drop non-name filler phrases or measurement remnants
            low = item.casefold()
            if not re.search(r"[a-zA-Z]", item):
                continue
            if len(item) < 3 or len(item) > 70:
                continue
            if re.match(r"^(or|and|also|see|etc|unknown|none|n/?a)\b", low):
                continue
            if re.search(r"\b(cm|mm|inch|gallon|litre|liter|pH|°[CF])\b", item, re.I):
                continue
            cleaned = sanitize_scraped_label(item)
            if cleaned:
                out.append(cleaned)
    return out


def extract_sci_candidates(italics, raw_text):
    candidates = []
    seen = set()
    for chunk in list(italics) + [raw_text]:
        clean = " ".join(re.sub(r"\[[^\]]*\]", "", str(chunk or "")).split()).strip()
        if not clean:
            continue
        # Specific species binomials or trinomials
        for m in re.finditer(r"\b([A-Z][a-z]{2,})(?:\s+\([A-Z][a-z]+\))?\s+([a-z][a-z-]{1,})\b", clean):
            g, ep = m.group(1), m.group(2)
            if ep in ("sp", "spp", "cf", "aff"):
                val = (g, "genus")
            else:
                val = (f"{g} {ep}", "species")
            if val not in seen:
                seen.add(val)
                candidates.append(val)
        # Genus-only strings like "Ancistrus spp."
        for m in re.finditer(r"\b([A-Z][a-z]{2,})\s+spp?\.?", clean):
            val = (m.group(1), "genus")
            if val not in seen:
                seen.add(val)
                candidates.append(val)
    return candidates


def fetch_wikipedia_html(title):
    req = urllib.request.Request(
        wiki_api_url(title),
        headers={"User-Agent": "FishTaxonomyHighlighter/1.2.0 (https://github.com/kmur/fish-taxonomy-highlighter)"},
    )
    payload = json.loads(urllib.request.urlopen(req, timeout=30).read().decode("utf-8"))
    return payload["parse"]["text"]["*"]


def find_columns(header_row):
    headers = [" ".join(cell[1].split()).casefold() for cell in header_row]
    common_idx = next((i for i, h in enumerate(headers) if "common name" in h), None)
    sci_idx = next((i for i, h in enumerate(headers) if "scientific name" in h or h == "taxonomy"), None)
    return common_idx, sci_idx


def build_aquarium_aliases(html_list, out_path, offline_merge=False):
    if isinstance(html_list, str):
        html_list = [html_list]
    fish = json.loads((ROOT / "data/fish.json").read_text(encoding="utf-8"))
    taxa = fish["taxa"]

    by_rank_name = defaultdict(list)
    by_alias_name = defaultdict(list)
    by_provisional_rank_name = defaultdict(list)
    for i, row in enumerate(taxa):
        r = row.get("rank")
        n = norm(row.get("accepted_name"))
        if not n:
            continue
        if row.get("flags", 0) & 1:
            by_provisional_rank_name[(r, n)].append(i)
            continue
        by_rank_name[(r, n)].append(i)
    for alias, tid, *_ in fish.get("aliases", []):
        if tid < len(taxa) and not (taxa[tid].get("flags", 0) & 1):
            r = taxa[tid].get("rank")
            by_alias_name[(r, norm(alias))].append(tid)

    def resolve(name, expected_rank=None, allow_provisional=False):
        key = norm(name)
        ranks_to_try = [expected_rank] if expected_rank else ["species", "genus", "family", "order"]
        for r in ranks_to_try:
            hits = by_rank_name.get((r, key), [])
            if len(hits) >= 1:
                return hits[0]
        for r in ranks_to_try:
            hits = by_alias_name.get((r, key), [])
            if len(hits) >= 1:
                return hits[0]
        if allow_provisional:
            for r in ranks_to_try:
                hits = by_provisional_rank_name.get((r, key), [])
                if len(hits) >= 1:
                    return hits[0]
        return None

    merged = {}  # (tid, lower_label, lang) -> [tid, label, priority] or [tid, label, priority, lang]
    wiki_rows = 0
    wiki_resolved = 0

    if offline_merge and Path(out_path).exists():
        existing = json.loads(Path(out_path).read_text(encoding="utf-8"))
        for row in existing.get("names", []):
            if not isinstance(row, list) or len(row) < 3:
                continue
            tid, label, prio = int(row[0]), str(row[1]), int(row[2])
            if prio == 1 and len(row) == 3 and 0 <= tid < len(taxa):
                cleaned = sanitize_scraped_label(label)
                if cleaned:
                    merged[(tid, norm(cleaned), "")] = [tid, cleaned, 1]

    for html in html_list:
        parser = WikiTableParser()
        parser.feed(html)
        for table in parser.tables:
            if len(table) < 2:
                continue
            common_idx, sci_idx = find_columns(table[0])
            if common_idx is None or sci_idx is None:
                continue
            need_col = max(common_idx, sci_idx)
            for row in table[1:]:
                if len(row) <= need_col or row[common_idx][0] != "td" or row[sci_idx][0] != "td":
                    continue
                wiki_rows += 1
                commons = split_common_names(row[common_idx][1])
                scis = extract_sci_candidates(row[sci_idx][2], row[sci_idx][1])
                if not commons or not scis:
                    continue
                resolved_ids = []
                for sci_name, expected_rank in scis:
                    tid = resolve(sci_name, expected_rank)
                    if tid is not None and tid not in resolved_ids:
                        resolved_ids.append(tid)
                if not resolved_ids:
                    continue
                wiki_resolved += 1
                for tid in resolved_ids:
                    for label in commons:
                        k = (tid, norm(label), "")
                        if k not in merged or merged[k][2] < 1:
                            merged[k] = [tid, label, 1]

    missing_curated = []
    for sci_name, expected_rank, label in CURATED_ALIASES + GAME_FISH_ALIASES:
        tid = resolve(sci_name, expected_rank, allow_provisional=True)
        if tid is None:
            missing_curated.append((sci_name, expected_rank, label))
            continue
        k = (tid, norm(label), "")
        merged[k] = [tid, label, 2]

    for sci_name, expected_rank, label, lang in MULTILINGUAL_ALIASES:
        tid = resolve(sci_name, expected_rank, allow_provisional=True)
        if tid is None:
            missing_curated.append((sci_name, expected_rank, label, lang))
            continue
        k = (tid, norm(label), lang)
        merged[k] = [tid, label, 2, lang]

    if missing_curated:
        raise RuntimeError(f"Curated aliases failed to resolve: {missing_curated}")

    names = sorted(merged.values(), key=lambda x: (-x[2], len(x), x[0], x[1].casefold(), x[1]))
    taxa_covered = len({row[0] for row in names})
    payload = {
        "schema": 1,
        "source": "Wikipedia: List of freshwater & marine aquarium fish species + curated aquarium aliases",
        "wikipedia_urls": [url for _, url in WIKI_PAGES],
        "wikipedia_url": WIKI_URL,
        "retrieved_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "license": "CC-BY-SA-4.0",
        "names": names,
    }
    encoded = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    Path(out_path).write_bytes(encoded)
    return {
        "path": str(Path(out_path).relative_to(ROOT)),
        "sha256": hashlib.sha256(encoded).hexdigest(),
        "byte_count": len(encoded),
        "entry_count": len(names),
        "taxon_count": taxa_covered,
        "wiki_rows": wiki_rows,
        "wiki_resolved": wiki_resolved,
        "retrieved_at": payload["retrieved_at"],
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default=str(ROOT / "data/aquarium-aliases.json"))
    parser.add_argument("--offline-merge", action="store_true", help="Reuse cached Wikipedia entries from existing --out file instead of fetching Wikipedia.")
    args = parser.parse_args()
    html_list = [] if args.offline_merge else [fetch_wikipedia_html(title) for title, _ in WIKI_PAGES]
    stats = build_aquarium_aliases(html_list, args.out, offline_merge=args.offline_merge)
    print(json.dumps(stats, indent=2))


if __name__ == "__main__":
    main()
