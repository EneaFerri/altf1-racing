#include <metal_stdlib>
using namespace metal;

// The lifelike sky (`LifelikeSky.swift`, 01_docs/macos.md#lifelike): one cube map per race, in high
// dynamic range. The air scatters the sun's light (Rayleigh and Mie), clouds are marched through as
// volumes lit by it; at night the stars and the floodlights' glow; at dusk the afterglow.

struct SkyFrame {
    float4 sun;      // towards the sun (xyz), its disc drawn (w: 1) or not (0: the light's own cube)
    float4 air;      // cloud cover 0…1, haze (1: a clear day's), brightness, seed
    float4 kind;     // night 0/1, dusk 0/1, the afterglow's direction on the horizon (x, z)
    uint face;
    uint2 from;      // this tile's first pixel
    uint size;
};

static float3 faceDirection(uint face, float2 p) {
    switch (face) {
        case 0: return float3(1, -p.y, -p.x);
        case 1: return float3(-1, -p.y, p.x);
        case 2: return float3(p.x, 1, p.y);
        case 3: return float3(p.x, -1, -p.y);
        case 4: return float3(p.x, -p.y, 1);
        default: return float3(-p.x, -p.y, -1);
    }
}

static uint hash3(int3 p) {
    uint h = uint(p.x) * 374761393u + uint(p.y) * 668265263u + uint(p.z) * 2147483647u;
    h = (h ^ (h >> 13)) * 1274126177u;
    return h ^ (h >> 16);
}

/// Gradient noise, -1…1.
static float gradient(float3 p) {
    float3 cell = floor(p);
    float3 f = p - cell;
    float3 u = f * f * f * (f * (f * 6 - 15) + 10);
    float n[8];
    for (int i = 0; i < 8; i++) {
        int3 o = int3(i & 1, (i >> 1) & 1, i >> 2);
        uint h = hash3(int3(cell) + o);
        float3 g = float3(h & 1023u, (h >> 10) & 1023u, (h >> 20) & 1023u) / 511.5 - 1;
        n[i] = dot(g, f - float3(o));
    }
    float4 x = mix(float4(n[0], n[2], n[4], n[6]), float4(n[1], n[3], n[5], n[7]), u.x);
    float2 y = mix(x.xz, x.yw, u.y);
    return mix(y.x, y.y, u.z);
}

static float fbm(float3 p, int octaves) {
    float sum = 0, size = 0.5;
    for (int i = 0; i < octaves; i++) {
        sum += gradient(p) * size;
        p = p * 2.03 + float3(17.1, 3.7, 9.2);
        size *= 0.5;
    }
    return sum;
}

constant float cloudBase = 1300;
constant float cloudTop = 2700;

/// The clouds' noise, tiling: how near `p` is to the closest of scattered points (1: on it).
static float billow(float3 p, int period, int seed) {
    int3 cell = int3(floor(p));
    float3 f = p - floor(p);
    float best = 1;
    for (int i = 0; i < 27; i++) {
        int3 o = int3(i % 3, (i / 3) % 3, i / 9) - 1;
        uint h = hash3((cell + o + period) % period + seed);
        float3 away = float3(o) + float3(h & 1023u, (h >> 10) & 1023u, (h >> 20) & 1023u) / 1023 - f;
        best = min(best, dot(away, away));
    }
    return 1 - sqrt(best);
}

/// The cumulus' shapes, drawn once and read by `skyCube`: heaped heads (r), and billows ever finer
/// to carve them with (g, b, a).
kernel void cloudShapes(texture3d<float, access::write> out [[texture(0)]], uint3 at [[thread_position_in_grid]]) {
    float3 p = (float3(at) + 0.5) / out.get_width();
    float heads = billow(p * 4, 4, 11) * 0.6 + billow(p * 8, 8, 23) * 0.28 + billow(p * 16, 16, 37) * 0.12;
    out.write(float4(heads, billow(p * 6, 6, 41), billow(p * 13, 13, 59), billow(p * 27, 27, 83)), at);
}

constexpr sampler wrapped(address::repeat, filter::linear);

/// How dense the cumulus is at `p` (m, the camera at 0), less than 0 where none stands at any
/// height; `fine`: its fluff too.
static float cloud(texture3d<float> shapes, float3 p, float cover, float seed, bool fine) {
    float h = (p.y - cloudBase) / (cloudTop - cloudBase);
    if (h < 0 || h > 1) return 0;
    float3 q = p + float3(seed * 7919 + h * 260, 0, seed * 6211);
    // Where the clouds stand, and how tall each grows: flat underneath, heaped up on top.
    float field = fbm(float3(q.x, 0, q.z) / 2600, 3) * 1.35 + 0.5;
    float grown = smoothstep(0.98 - cover, 1.4 - cover, field);
    if (grown <= 0) return -1;
    float top = 0.3 + 0.7 * grown;
    float full = smoothstep(0.0, 0.07, h) * (1 - smoothstep(top * 0.3, top, h)) * sqrt(grown);
    float heads = shapes.sample(wrapped, q / 3100, level(0)).r;
    float body = saturate((heads - 0.78 + full * 0.62) / 0.3);
    if (body <= 0) return 0;
    float3 carve = shapes.sample(wrapped, q / 690, level(0)).gba;
    float worn = carve.x * 0.55 + carve.y * 0.3 + carve.z * 0.15;
    if (fine) worn = worn * 0.76 + shapes.sample(wrapped, q / 163, level(0)).g * 0.16 + shapes.sample(wrapped, q / 163, level(0)).b * 0.08;
    // Round heads above, ragged wisps underneath.
    worn = mix(worn, 1 - worn, saturate(h * 9));
    return saturate((body - worn * 0.62) / 0.3);
}

static float phase(float c, float g) { return (1 - g * g) / (4 * M_PI_F * pow(1 + g * g - 2 * g * c, 1.5)); }

constant float3 rayleigh = float3(5.8e-6, 13.5e-6, 33.1e-6);
constant float ground = 6360e3;
constant float airTop = 6420e3;

static float toSphere(float3 o, float3 d, float r) {
    float b = dot(o, d), c = dot(o, o) - r * r, k = b * b - c;
    return k < 0 ? -1 : -b + sqrt(k);
}

/// The light the air scatters towards the eye along `d`, and (`through`) how much passes it.
static float3 scattered(float3 d, float3 sun, float haze) {
    float3 mie = float3(4e-6) * haze;
    float3 o = float3(0, ground + 40, 0);
    float far = toSphere(o, d, airTop);
    const int steps = 24;
    float dt = far / steps;
    float2 deep = 0;
    float3 r = 0, m = 0;
    for (int i = 0; i < steps; i++) {
        float3 p = o + d * ((i + 0.5) * dt);
        float h = length(p) - ground;
        float2 thin = exp(-float2(h / 8000, h / 1200)) * dt;
        deep += thin;
        float ds = toSphere(p, sun, airTop) / 8;
        float2 light = 0;
        for (int j = 0; j < 8; j++) {
            float hs = length(p + sun * ((j + 0.5) * ds)) - ground;
            light += exp(-float2(max(hs, 0.0) / 8000, max(hs, 0.0) / 1200)) * ds;
        }
        float3 pass = exp(-(rayleigh * (deep.x + light.x) + mie * 1.1 * (deep.y + light.y)));
        r += pass * thin.x;
        m += pass * thin.y;
    }
    float c = dot(d, sun);
    float3 once = r * rayleigh * 3 / (16 * M_PI_F) * (1 + c * c) + m * mie * phase(c, 0.76);
    // Light scattered more than once: paler, from every side, thickest at the horizon.
    float3 more = (1 - exp(-(rayleigh * deep.x + mie * deep.y))) * float3(0.034, 0.042, 0.052) * saturate(sun.y * 2 + 0.2);
    return once * 20 + more * 9;
}

/// The colour of the sky behind the clouds at night or dusk.
static float3 darkSky(constant SkyFrame &f, float3 d) {
    float up = max(d.y, 0.0);
    float2 flat = normalize(d.xz + 1e-5);
    if (f.kind.y > 0) {
        float west = 0.5 + 0.5 * dot(flat, f.kind.zw);
        float3 c = mix(float3(0.085, 0.105, 0.165), float3(0.009, 0.022, 0.068), pow(up, 0.45));
        c += float3(1.0, 0.40, 0.10) * exp(-up * 10) * (0.03 + 0.8 * west * west * west);
        c += float3(0.30, 0.135, 0.105) * exp(-up * 4.2) * 0.3 * west * west;
        return c;
    }
    float3 c = mix(float3(0.0042, 0.0052, 0.0125), float3(0.0006, 0.001, 0.0034), pow(up, 0.5));
    return c + float3(0.085, 0.045, 0.02) * exp(-up * 15) + float3(0.012, 0.009, 0.007) * exp(-up * 4);
}

static float3 stars(float3 d) {
    float3 sum = 0;
    for (int layer = 0; layer < 2; layer++) {
        float3 p = d * (layer ? 190.0 : 95.0);
        int3 cell = int3(floor(p));
        uint h = hash3(cell + layer * 71);
        if ((h & 63u) > 2u) continue;
        float3 at = float3(cell) + float3((h >> 6) & 255u, (h >> 14) & 255u, (h >> 22) & 255u) / 255 * 0.6 + 0.2;
        float away = length(cross(at, d)) ;
        float bright = pow(float((h >> 9) & 255u) / 255, 3.0);
        float3 tint = mix(float3(1, 0.82, 0.66), float3(0.72, 0.83, 1), float((h >> 17) & 255u) / 255);
        sum += tint * smoothstep(0.16, 0.0, away) * (0.05 + bright * 0.9);
    }
    return sum;
}

kernel void skyCube(texturecube<float, access::write> out [[texture(0)]],
                    texture3d<float> shapes [[texture(1)]],
                    constant SkyFrame &f [[buffer(0)]],
                    uint2 tile [[thread_position_in_grid]]) {
    uint2 at = tile + f.from;
    if (at.x >= f.size || at.y >= f.size) return;
    float2 p = (float2(at) + 0.5) / f.size * 2 - 1;
    float3 d = normalize(faceDirection(f.face, p));
    float3 sun = f.sun.xyz;
    bool dark = f.kind.x > 0 || f.kind.y > 0;
    // Below the horizon: the land's bounce, hazy where it meets the sky.
    float3 across = normalize(float3(d.x, max(d.y, 0.002), d.z));
    float3 c = dark ? darkSky(f, across) : scattered(across, sun, f.air.y);
    if (d.y < 0) {
        float3 land = dark ? float3(0.004, 0.004, 0.005) : float3(0.11, 0.115, 0.085);
        c = mix(c * 0.85, land, saturate(-d.y * 6));
        out.write(float4(c * f.air.z, 1), at, f.face);
        return;
    }

    float c2s = dot(d, sun);
    float3 sunlight = dark ? 0 : exp(-(rayleigh * 8000 + float3(4e-6) * f.air.y * 1200) / max(sun.y, 0.06)) * 20;
    if (!dark && f.sun.w > 0) {
        // The disc, and the lens' glare round it.
        c += sunlight * (smoothstep(0.99996, 0.999985, c2s) * 4 + pow(saturate(c2s), 1800.0) * 0.35 + pow(saturate(c2s), 180.0) * 0.022);
    }
    if (dark) c += stars(d) * smoothstep(0.08, 0.5, d.y) * (f.kind.y > 0 ? 0.18 : 0.8);

    // Ice clouds far above: combed out by the wind.
    float lift = max(d.y, 0.015);
    float2 high = d.xz / (lift + 0.09) * 1.15 + f.air.w * 31;
    float2 comb = float2(high.x * 0.45 + high.y * 0.2, high.y * 1.7 - high.x * 0.3);
    float veil = fbm(float3(comb + fbm(float3(high * 0.8, 5), 3) * 0.8, 2.3), 6) + 0.5;
    float ice = smoothstep(0.46, 0.95, veil) * smoothstep(0.03, 0.3, d.y) * (0.25 + 0.5 * f.air.x);
    float3 iceLight;
    if (dark) {
        iceLight = f.kind.y > 0 ? float3(0.2, 0.095, 0.075) * (0.35 + 0.8 * saturate(dot(normalize(d.xz + 1e-5), f.kind.zw))) + 0.008
                                : float3(0.0055, 0.0055, 0.0075);
    } else {
        iceLight = sunlight * 0.036 + sunlight * phase(c2s, 0.7) * 0.06 + float3(0.05, 0.065, 0.09) * 1.4;
    }
    c = mix(c, iceLight, ice * 0.62);

    // The cumulus: marched through from its base to its top.
    if (f.air.x > 0 && d.y > 0.012) {
        // The Earth's curve brings the layer down to the horizon.
        float3 o = float3(0, 6371e3, 0);
        float near = toSphere(o, d, 6371e3 + cloudBase), far = toSphere(o, d, 6371e3 + cloudTop);
        if (near < 60e3) {
            // Steps as long as the eye can tell at that distance.
            const int steps = 300;
            float t = near;
            float jitter = float(hash3(int3(int2(at), int(f.face))) & 1023u) / 1023;
            float through = 1;
            float3 light = 0;
            float forward = phase(c2s, 0.72) * 0.7 + phase(c2s, -0.15) * 0.5;
            float first = -1;
            float3 toLight = dark ? float3(0, -1, 0) : sun;
            for (int i = 0; i < steps && through > 0.02; i++) {
                float dt = clamp(t * 0.0045, 8.0, 90.0);
                t += dt * (i == 0 ? jitter : 1.0);
                if (t > far) break;
                float3 q = d * t;
                q.y = length(q + o) - 6371e3;
                float dense = cloud(shapes, q, f.air.x, f.air.w, true);
                if (dense < 0) t += dt * 1.5;
                if (dense <= 0) continue;
                if (first < 0) first = t;
                float shade = 0, reach = 55;
                for (int j = 0; j < 5; j++) {
                    shade += max(cloud(shapes, q + toLight * reach, f.air.x, f.air.w, j < 2), 0.0) * reach * 0.75;
                    reach *= 1.9;
                }
                float up = saturate((q.y - cloudBase) / (cloudTop - cloudBase));
                float3 lit;
                if (dark) {
                    // Lit from below by the circuit's floodlights, or by the afterglow.
                    float west = 0.5 + 0.5 * dot(normalize(d.xz + 1e-5), f.kind.zw);
                    lit = f.kind.y > 0 ? float3(0.34, 0.145, 0.085) * west * west * (1 - up * 0.6) + float3(0.016, 0.018, 0.03)
                                       : float3(0.016, 0.0135, 0.0125) * (1.1 - up);
                } else {
                    // Straight light, and what the cloud passes on inside itself.
                    float beam = exp(-shade * 0.012) + 0.35 * exp(-shade * 0.0028);
                    lit = sunlight * beam * (forward * 0.42 + 0.028) + float3(0.16, 0.21, 0.29) * (0.38 + 0.62 * up);
                }
                float pass = exp(-dense * dt * 0.0135);
                light += lit * (1 - pass) * through;
                through *= pass;
            }
            if (first > 0) {
                float far = 1 - exp(-first / (24e3 / max(f.air.y, 0.4)));
                float3 seen = light + c * through;
                c = mix(seen, c, far * (1 - through));
            }
        }
    }
    if (f.sun.w == 0) {
        // As a light it counts less blue than it looks: walls, trees and ground send theirs back.
        c = mix(c, float3(dot(c, float3(0.2126, 0.7152, 0.0722))), dark ? 0.0 : 0.55);
    }
    out.write(float4(max(c, 0.0) * f.air.z, 1), at, f.face);
}
