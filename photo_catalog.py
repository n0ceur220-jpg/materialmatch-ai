"""
Hand-picked photos for the most common materials.

Each photo was checked by eye, so cards for these materials always show the
right thing. Anything not listed here falls back to a Wikimedia search
(see images.py).

To change a photo: open the material's page on Wikimedia Commons, copy a
thumbnail link (the "500px-..." one) and replace "url", "credit", "license"
and "page" below. All photos are free licenses (CC / public domain); the
author and license are shown under each photo in the app.
"""

import re

CATALOG = {
    "aerated_block": {
        "url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c5/-2021-01-23_Aerated_concrete_Block_wall_with_protruding_wall_ties%2C_Trimingham%2C_Norfolk.JPG/500px--2021-01-23_Aerated_concrete_Block_wall_with_protruding_wall_ties%2C_Trimingham%2C_Norfolk.JPG",
        "credit": "Kolforn", "license": "CC BY-SA 4.0",
        "page": "https://commons.wikimedia.org/wiki/File:-2021-01-23_Aerated_concrete_Block_wall_with_protruding_wall_ties,_Trimingham,_Norfolk.JPG",
    },
    "brick": {
        "url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/7d/Close_up_of_Red_Brick_Wall_in_Toronto%2C_Canada.jpg/500px-Close_up_of_Red_Brick_Wall_in_Toronto%2C_Canada.jpg",
        "credit": "Silver Dovelet", "license": "CC BY-SA 4.0",
        "page": "https://commons.wikimedia.org/wiki/File:Close_up_of_Red_Brick_Wall_in_Toronto,_Canada.jpg",
    },
    "ceramic_block": {
        "url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/77/Wienerberger_POROTHERM_brick_ceiling_-_MIAKO_angle.jpg/500px-Wienerberger_POROTHERM_brick_ceiling_-_MIAKO_angle.jpg",
        "credit": "Kozuch", "license": "CC BY-SA 3.0",
        "page": "https://commons.wikimedia.org/wiki/File:Wienerberger_POROTHERM_brick_ceiling_-_MIAKO_angle.jpg",
    },
    "concrete": {
        "url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/25/Concrete_aggregate_grinding.JPG/500px-Concrete_aggregate_grinding.JPG",
        "credit": "Wikimedia Commons", "license": "Public domain",
        "page": "https://commons.wikimedia.org/wiki/File:Concrete_aggregate_grinding.JPG",
    },
    "reinforced_concrete": {
        "url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/1c/Reinforced_concrete_rusted_rebars_german_bunkers_Pointe_du_Hoc.jpg/500px-Reinforced_concrete_rusted_rebars_german_bunkers_Pointe_du_Hoc.jpg",
        "credit": "Jebulon", "license": "CC0",
        "page": "https://commons.wikimedia.org/wiki/File:Reinforced_concrete_rusted_rebars_german_bunkers_Pointe_du_Hoc.jpg",
    },
    "mineral_wool": {
        "url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/10/Arrangement_Mineralwolle.jpeg/500px-Arrangement_Mineralwolle.jpeg",
        "credit": "FMI Fachverband Mineralwolleindustrie", "license": "CC BY-SA 3.0 de",
        "page": "https://commons.wikimedia.org/wiki/File:Arrangement_Mineralwolle.jpeg",
    },
    "eps": {
        "url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/87/Insulation_3.jpg/500px-Insulation_3.jpg",
        "credit": "Tiia Monto", "license": "CC BY-SA 3.0",
        "page": "https://commons.wikimedia.org/wiki/File:Insulation_3.jpg",
    },
    "xps": {
        "url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/17/Su%C4%8Dany%2C_rekonstrukce_domu_na_ulici_%C4%8Eurka_Langsfelda_%286%29%2C_b%C3%BDval%C3%A1_l%C3%A9k%C3%A1rna._Pr%C3%A1ce_na_odizolov%C3%A1n%C3%AD_stavby.jpg/500px-Su%C4%8Dany%2C_rekonstrukce_domu_na_ulici_%C4%8Eurka_Langsfelda_%286%29%2C_b%C3%BDval%C3%A1_l%C3%A9k%C3%A1rna._Pr%C3%A1ce_na_odizolov%C3%A1n%C3%AD_stavby.jpg",
        "credit": "PavelKaras13", "license": "CC BY-SA 4.0",
        "page": "https://commons.wikimedia.org/wiki/File:Su%C4%8Dany,_rekonstrukce_domu_na_ulici_%C4%8Eurka_Langsfelda_(6),_b%C3%BDval%C3%A1_l%C3%A9k%C3%A1rna._Pr%C3%A1ce_na_odizolov%C3%A1n%C3%AD_stavby.jpg",
    },
    "metal_roof": {
        "url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f5/Standing_seam_metal_roof_-_white.jpg/500px-Standing_seam_metal_roof_-_white.jpg",
        "credit": "Wikideas1", "license": "CC0",
        "page": "https://commons.wikimedia.org/wiki/File:Standing_seam_metal_roof_-_white.jpg",
    },
    "metal_tile": {
        "url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f6/Red_metal_tile_on_a_home.jpg/500px-Red_metal_tile_on_a_home.jpg",
        "credit": "MetalJean", "license": "CC BY 3.0",
        "page": "https://commons.wikimedia.org/wiki/File:Red_metal_tile_on_a_home.jpg",
    },
    "shingles": {
        "url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/72/Failure_of_asphalt_shingles_allowing_roof_leakage.JPG/500px-Failure_of_asphalt_shingles_allowing_roof_leakage.JPG",
        "credit": "DMahalko , Dale Mahalko, Gilman, WI, USA -- Email: dmahalko@", "license": "CC BY-SA 3.0",
        "page": "https://commons.wikimedia.org/wiki/File:Failure_of_asphalt_shingles_allowing_roof_leakage.JPG",
    },
    "sandwich_panel": {
        "url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/ea/Industrial_building_clad_in_PUF_sandwich_panels%2C_India.jpg/500px-Industrial_building_clad_in_PUF_sandwich_panels%2C_India.jpg",
        "credit": "Nikhil Gupta", "license": "CC BY-SA 4.0",
        "page": "https://commons.wikimedia.org/wiki/File:Industrial_building_clad_in_PUF_sandwich_panels,_India.jpg",
    },
    "drywall": {
        "url": "https://upload.wikimedia.org/wikipedia/commons/3/3e/Drywall.jpg",
        "credit": "Amaxson at English Wikipedia", "license": "Public domain",
        "page": "https://commons.wikimedia.org/wiki/File:Drywall.jpg",
    },
    "plaster": {
        "url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/0d/Mustard_rough_cast_finish_clean_seamless_building_plaster_wall_texture.jpg/500px-Mustard_rough_cast_finish_clean_seamless_building_plaster_wall_texture.jpg",
        "credit": "Sisters.seamless", "license": "CC0",
        "page": "https://commons.wikimedia.org/wiki/File:Mustard_rough_cast_finish_clean_seamless_building_plaster_wall_texture.jpg",
    },
    "porcelain_tile": {
        "url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a8/Polished_Porcelain_Floor_Tiling.jpg/500px-Polished_Porcelain_Floor_Tiling.jpg",
        "credit": "ColumbD", "license": "CC BY-SA 4.0",
        "page": "https://commons.wikimedia.org/wiki/File:Polished_Porcelain_Floor_Tiling.jpg",
    },
    "laminate": {
        "url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a1/801_Fumed_Brazilian_Oak_Pavimento_Floors.png/500px-801_Fumed_Brazilian_Oak_Pavimento_Floors.png",
        "credit": "PNIKULRATHOD", "license": "CC BY-SA 4.0",
        "page": "https://commons.wikimedia.org/wiki/File:801_Fumed_Brazilian_Oak_Pavimento_Floors.png",
    },
    "timber_frame": {
        "url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a5/Timber_frame_house_under_construction%2C_New_Zealand.jpg/500px-Timber_frame_house_under_construction%2C_New_Zealand.jpg",
        "credit": "L Maule", "license": "CC BY-SA 4.0",
        "page": "https://commons.wikimedia.org/wiki/File:Timber_frame_house_under_construction,_New_Zealand.jpg",
    },
    "glulam": {
        "url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/06/Stade_soccer_TELUS-ULaval.jpg/500px-Stade_soccer_TELUS-ULaval.jpg",
        "credit": "Cephas", "license": "CC BY-SA 3.0",
        "page": "https://commons.wikimedia.org/wiki/File:Stade_soccer_TELUS-ULaval.jpg",
    },
    "wood_cladding": {
        "url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/23/Bike_and_cladding_Tr%C3%A6_Sydhavnen_Tr%C3%A6_office_block_Southern_Harbour_Aarhus_Denmark.jpg/500px-Bike_and_cladding_Tr%C3%A6_Sydhavnen_Tr%C3%A6_office_block_Southern_Harbour_Aarhus_Denmark.jpg",
        "credit": "Ciara Ní Riain", "license": "CC BY-SA 4.0",
        "page": "https://commons.wikimedia.org/wiki/File:Bike_and_cladding_Tr%C3%A6_Sydhavnen_Tr%C3%A6_office_block_Southern_Harbour_Aarhus_Denmark.jpg",
    },
    "glass_facade": {
        "url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a7/Glass_curtain_wall_architecture_building.jpg/500px-Glass_curtain_wall_architecture_building.jpg",
        "credit": "Navaneeth Krishnan S", "license": "CC BY-SA 3.0",
        "page": "https://commons.wikimedia.org/wiki/File:Glass_curtain_wall_architecture_building.jpg",
    },
    "natural_stone": {
        "url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/24/City_wall_close.jpg/500px-City_wall_close.jpg",
        "credit": "Fourdee at English Wikipedia", "license": "Public domain",
        "page": "https://commons.wikimedia.org/wiki/File:City_wall_close.jpg",
    },
    "fiber_cement": {
        "url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c4/Fiber_cement_siding.jpg/500px-Fiber_cement_siding.jpg",
        "credit": "Wikideas1", "license": "CC0",
        "page": "https://commons.wikimedia.org/wiki/File:Fiber_cement_siding.jpg",
    },
    "corten": {
        "url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/0d/Troy_Museum_9913.jpg/500px-Troy_Museum_9913.jpg",
        "credit": "Dosseman", "license": "CC BY-SA 4.0",
        "page": "https://commons.wikimedia.org/wiki/File:Troy_Museum_9913.jpg",
    },
    "polycarbonate": {
        "url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a1/Twinwall_Polycarbonate_Sheet.jpg/500px-Twinwall_Polycarbonate_Sheet.jpg",
        "credit": "MaterialScience100", "license": "CC BY-SA 4.0",
        "page": "https://commons.wikimedia.org/wiki/File:Twinwall_Polycarbonate_Sheet.jpg",
    },
    "pvc_window": {
        "url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/42/Corner-PVC-window-in-renovating-room-left.jpg/500px-Corner-PVC-window-in-renovating-room-left.jpg",
        "credit": "WorkerDi", "license": "CC BY-SA 4.0",
        "page": "https://commons.wikimedia.org/wiki/File:Corner-PVC-window-in-renovating-room-left.jpg",
    },
    "acp": {
        "url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/ed/Aluminium_composite_material.png/500px-Aluminium_composite_material.png",
        "credit": "Phoenix7777", "license": "CC BY-SA 4.0",
        "page": "https://commons.wikimedia.org/wiki/File:Aluminium_composite_material.png",
    },
    "linoleum": {
        "url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/b/b9/Linoleum_floor.jpeg/500px-Linoleum_floor.jpeg",
        "credit": "blahedo", "license": "CC BY-SA 2.5",
        "page": "https://commons.wikimedia.org/wiki/File:Linoleum_floor.jpeg",
    },
    "parquet": {
        "url": "https://thumb.wikimedia.org/wikipedia/commons/thumb/b/b6/Artisan-poncage-parquet-paris-francois-gaillard_08.jpg/500px-Artisan-poncage-parquet-paris-francois-gaillard_08.jpg",
        "credit": "Francois gaillard", "license": "CC BY-SA 4.0",
        "page": "https://commons.wikimedia.org/wiki/File:Artisan-poncage-parquet-paris-francois-gaillard_08.jpg",
    },
}

# Which photo to use for a search phrase from the AI (English, lowercase).
# Rules are checked top to bottom and the first match wins, so the more
# specific ones come first ("stone wool" must hit mineral wool, not stone).
RULES = [
    (r"aerated|autoclaved|\baac\b|gas ?blocks?|gas ?silicate|foam ?concrete|cellular concrete", "aerated_block"),
    (r"ceramic blocks?|clay blocks?|hollow (clay|bricks?|ceramic)|porotherm|warm ceramic", "ceramic_block"),
    (r"mineral wool|rock ?wool|stone ?wool|glass ?wool|basalt (wool|fib(er|re)|insulation|slabs?)"
     r"|insulation (rolls?|slabs?|batts?)", "mineral_wool"),
    (r"\bxps\b|extruded (polystyrene|foam)", "xps"),
    (r"\beps\b|polystyrene|styrofoam|foam (boards?|plastic)|penoplast", "eps"),
    (r"sandwich|\bsips?\b|structural insulated", "sandwich_panel"),
    (r"drywall|plaster ?boards?|gypsum ?(boards?|panels?)|sheetrock", "drywall"),
    (r"plaster|stucco", "plaster"),
    (r"reinforced concrete|ferroconcrete|rebar|precast|monolithic", "reinforced_concrete"),
    (r"fib(er|re) ?cement|cement ?(boards?|panels?)|siding", "fiber_cement"),
    (r"concrete|cement", "concrete"),
    (r"bricks?", "brick"),
    (r"metal (roof(ing)? )?tiles?|steel tiles?", "metal_tile"),
    (r"standing seam|metal roof|steel roof|roofing sheets?|corrugated|profiled sheets?|trapezoidal", "metal_roof"),
    (r"shingles?|bitumen|asphalt roof|soft roof", "shingles"),
    (r"porcelain|stoneware|ceramic tiles?|(floor|wall) tiles?|tiled? floor|ceramic granite", "porcelain_tile"),
    (r"glulam|glued laminated|laminated (timber|veneer)|\bclt\b|cross laminated|mass timber", "glulam"),
    (r"laminate", "laminate"),
    (r"parquet|hardwood floor|wood(en)? floor|engineered wood|floor ?boards?", "parquet"),
    (r"linoleum|vinyl floor|\blvt\b|pvc floor", "linoleum"),
    (r"(timber|wood|wooden) fram|frame house|framing", "timber_frame"),
    (r"(wood|timber|wooden) (cladding|siding|facade|panels?|boards?)|lining boards?|block ?house|thermowood|larch",
     "wood_cladding"),
    (r"cor ?ten|weathering steel|rust(y|ed) steel", "corten"),
    (r"aluminium composite|aluminum composite|composite (panels?|cladding|material)|\bacp\b|\bacm\b|alucobond", "acp"),
    (r"polycarbonate|twin ?wall|multi ?wall|cellular plastic", "polycarbonate"),
    (r"(pvc|upvc|plastic|vinyl) windows?|metal ?plastic|double glaz|triple glaz", "pvc_window"),
    (r"curtain wall|\bglass\b|glazing|glazed", "glass_facade"),
    (r"natural stone|granite|marble|limestone|sandstone|travertine|slate|basalt|stone", "natural_stone"),
]

_RULES = [(re.compile(pattern), key) for pattern, key in RULES]


def pick(query):
    """Hand-picked photo for this search phrase, or None if none fits."""
    for pattern, key in _RULES:
        if pattern.search(query):
            return CATALOG.get(key)
    return None
