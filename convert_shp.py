"""Convert Shapefile from UTM 48S to WGS84 GeoJSON."""
import shapefile
import json
import math

SHP_PATH = r"Asli_SHP Pertek_232425\asli_SHP Pertek_232425_.shp"
OUT_PATH = "SHP_Pertek.geojson"

# UTM Zone 48S parameters
UTM_ZONE = 48
IS_SOUTH = True
K0 = 0.9996
A = 6378137.0
F = 1/298.257223563
E = math.sqrt(2*F - F*F)
E2 = E*E
E_PRIME2 = E2/(1-E2)
CM = (UTM_ZONE - 1)*6 - 180 + 3  # central meridian = 105

def utm_to_latlon(easting, northing):
    """Convert UTM to lat/lon (WGS84)."""
    x = easting - 500000.0
    y = northing
    if IS_SOUTH:
        y = y - 10000000.0
    
    M = y / K0
    mu = M / (A * (1 - E2/4 - 3*E2**2/64 - 5*E2**3/256))
    
    e1 = (1 - math.sqrt(1-E2)) / (1 + math.sqrt(1-E2))
    
    phi1 = mu + (3*e1/2 - 27*e1**3/32)*math.sin(2*mu) + \
           (21*e1**2/16 - 55*e1**4/32)*math.sin(4*mu) + \
           (151*e1**3/96)*math.sin(6*mu) + \
           (1097*e1**4/512)*math.sin(8*mu)
    
    sin_phi1 = math.sin(phi1)
    cos_phi1 = math.cos(phi1)
    tan_phi1 = math.tan(phi1)
    
    N1 = A / math.sqrt(1 - E2*sin_phi1**2)
    T1 = tan_phi1**2
    C1 = E_PRIME2 * cos_phi1**2
    R1 = A*(1-E2) / (1-E2*sin_phi1**2)**1.5
    D = x / (N1*K0)
    
    lat = phi1 - (N1*tan_phi1/R1) * (
        D**2/2 - (5+3*T1+10*C1-4*C1**2-9*E_PRIME2)*D**4/24 +
        (61+90*T1+298*C1+45*T1**2-252*E_PRIME2-3*C1**2)*D**6/720
    )
    
    lon = (D - (1+2*T1+C1)*D**3/6 +
           (5-2*C1+28*T1-3*C1**2+8*E_PRIME2+24*T1**2)*D**5/120) / cos_phi1
    
    lat_deg = math.degrees(lat)
    lon_deg = math.degrees(lon) + CM
    
    return [lon_deg, lat_deg]

def convert_coords(coords):
    """Recursively convert coordinate arrays."""
    if isinstance(coords[0], (int, float)):
        return utm_to_latlon(coords[0], coords[1])
    return [convert_coords(c) for c in coords]

sf = shapefile.Reader(SHP_PATH, encoding='utf-8')
fields = [f[0] for f in sf.fields[1:]]

features = []
for sr in sf.shapeRecords():
    geom = sr.shape.__geo_interface__
    props = dict(zip(fields, sr.record))
    for k, v in props.items():
        if isinstance(v, (bytes, bytearray)):
            props[k] = v.decode('utf-8', errors='replace')
    
    # Reproject geometry
    if 'coordinates' in geom:
        geom['coordinates'] = convert_coords(geom['coordinates'])
    
    features.append({
        "type": "Feature",
        "properties": props,
        "geometry": geom
    })

geojson = {"type": "FeatureCollection", "features": features}

with open(OUT_PATH, 'w', encoding='utf-8') as f:
    json.dump(geojson, f, ensure_ascii=False, default=str)

print(f"✅ Converted {len(features)} features (UTM 48S → WGS84)")
if features and features[0]['geometry']['coordinates']:
    sample = features[0]['geometry']
    # Get first coordinate
    c = sample['coordinates']
    while isinstance(c[0], list):
        c = c[0]
    print(f"Sample coord: lon={c[0]:.6f}, lat={c[1]:.6f}")
