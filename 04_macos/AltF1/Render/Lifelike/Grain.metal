#include <metal_stdlib>
using namespace metal;

// The lifelike surfaces' grain (`LifelikeTextures.swift`): tiling maps drawn once on the GPU, each a
// tone (r), two broad variations (g, b) and a height (a), with the normals of that height beside it.

static float rnd(int2 cell, int period, uint seed) {
    cell = ((cell % period) + period) % period;
    uint h = uint(cell.x) * 374761393u + uint(cell.y) * 668265263u + seed * 2246822519u;
    h = (h ^ (h >> 13)) * 1274126177u;
    return float((h ^ (h >> 16)) & 0xffffffu) / 16777215.0;
}

static float value(float2 p, int period, uint seed) {
    int2 c = int2(floor(p));
    float2 f = fract(p);
    f = f * f * f * (f * (f * 6 - 15) + 10);
    return mix(mix(rnd(c, period, seed), rnd(c + int2(1, 0), period, seed), f.x),
               mix(rnd(c + int2(0, 1), period, seed), rnd(c + int2(1, 1), period, seed), f.x), f.y);
}

static float broad(float2 uv, int period, int octaves, uint seed) {
    float sum = 0, size = 0.5, all = 0;
    for (int i = 0; i < octaves; i++) {
        sum += value(uv * period, period, seed + i) * size;
        all += size;
        size *= 0.5;
        period *= 2;
    }
    return sum / all;
}

/// Stones pressed together, `period` across: how high this point stands (x) and its stone's own
/// number (y).
static float2 stones(float2 uv, int period, uint seed) {
    float2 p = uv * period;
    int2 c = int2(floor(p));
    float first = 9, second = 9, id = 0;
    for (int y = -1; y <= 1; y++) {
        for (int x = -1; x <= 1; x++) {
            int2 o = c + int2(x, y);
            float2 at = float2(o) + float2(rnd(o, period, seed), rnd(o, period, seed + 1)) * 0.9 + 0.05;
            float d = distance(p, at) * (0.8 + 0.4 * rnd(o, period, seed + 2));
            if (d < first) {
                second = first;
                first = d;
                id = rnd(o, period, seed + 3);
            } else if (d < second) second = d;
        }
    }
    return float2(smoothstep(0.0, 0.32, second - first), id);
}

struct Grain {
    float tone, height;
};

/// Rolled asphalt: small stones worn flat in dark bitumen.
static Grain asphalt(float2 uv) {
    float2 big = stones(uv, 150, 11);
    float2 small = stones(uv, 330, 17);
    float stone = big.y > 0.52 ? big.x : 0;
    float fine = small.x * 0.6;
    float height = max(stone, fine) * (0.8 + 0.2 * value(uv * 640, 640, 5));
    float tone = 0.3 + fine * (0.16 + 0.3 * small.y) + stone * (0.05 + 0.5 * rnd(int2(big.y * 9999, 3), 100000, 7));
    return { tone, height };
}

/// Turf from above: blades lying every way over each other, dark between them.
static Grain grass(float2 uv) {
    float height = 0, tone = 0.12;
    for (uint layer = 0; layer < 9; layer++) {
        int period = 46 + int(layer) * 5;
        float2 p = uv * period;
        int2 c = int2(floor(p));
        for (int y = -1; y <= 1; y++) {
            for (int x = -1; x <= 1; x++) {
                int2 o = c + int2(x, y);
                float2 root = float2(o) + float2(rnd(o, period, layer * 9 + 21), rnd(o, period, layer * 9 + 22));
                float a = rnd(o, period, layer * 9 + 23) * 2 * M_PI_F;
                float2 along = float2(cos(a), sin(a));
                float2 d = p - root;
                float t = dot(d, along) / 1.15;
                if (t < 0 || t > 1) continue;
                float bend = (rnd(o, period, layer * 9 + 24) - 0.5) * 0.7 * t * t;
                float side = abs(dot(d, float2(-along.y, along.x)) - bend);
                float wide = 0.085 * (1 - t * t * 0.9);
                if (side > wide) continue;
                float h = (0.25 + 0.75 * t) * (0.45 + 0.55 * float(layer + 1) / 9);
                if (h > height) {
                    height = h;
                    tone = 0.24 + 0.5 * t * (0.6 + 0.4 * rnd(o, period, layer * 9 + 25)) + 0.12 * (1 - side / wide) + 0.1 * float(layer) / 9;
                }
            }
        }
    }
    return { tone, height };
}

/// A gravel trap: round pebbles heaped.
static Grain gravel(float2 uv) {
    float2 big = stones(uv, 44, 31), small = stones(uv, 96, 37);
    bool top = big.y > 0.3;
    float height = top ? 0.35 + 0.65 * sqrt(big.x) : 0.5 * sqrt(small.x);
    float tone = (top ? 0.42 + 0.5 * big.y : 0.3 + 0.4 * small.y) * (0.55 + 0.45 * (top ? big.x : small.x));
    return { tone, height };
}

/// Cast concrete: smooth, pores and the grain of its cement.
static Grain concrete(float2 uv) {
    float grain = value(uv * 420, 420, 41) * 0.5 + value(uv * 210, 210, 42) * 0.5;
    float2 pore = stones(uv, 60, 43);
    float hole = pore.y > 0.86 ? 1 - smoothstep(0.0, 0.2, 1 - pore.x) : 0;
    float cloudy = broad(uv, 5, 6, 44);
    return { 0.5 + (cloudy - 0.5) * 0.5 + (grain - 0.5) * 0.16 - hole * 0.22, 0.6 + (grain - 0.5) * 0.25 + (cloudy - 0.5) * 0.3 - hole * 0.4 };
}

static Grain grain(uint kind, float2 uv) {
    switch (kind) {
        case 0: return asphalt(uv);
        case 1: return grass(uv);
        case 2: return gravel(uv);
        default: return concrete(uv);
    }
}

/// `what`: the surface (x) and how deep its relief is, in texels (y).
kernel void surfaceGrain(texture2d<float, access::write> tones [[texture(0)]],
                         texture2d<float, access::write> normals [[texture(1)]],
                         constant float2 &what [[buffer(0)]],
                         uint2 at [[thread_position_in_grid]]) {
    float size = tones.get_width();
    float2 uv = (float2(at) + 0.5) / size;
    uint kind = uint(what.x);
    Grain here = grain(kind, uv);
    float right = grain(kind, uv + float2(1 / size, 0)).height, down = grain(kind, uv + float2(0, 1 / size)).height;
    float3 n = normalize(float3((here.height - right) * what.y, (here.height - down) * what.y, 1));
    // The broad variations spread over the whole range: noise keeps to its middle.
    float2 wide = saturate((float2(broad(uv, 4, 7, 51), broad(uv + 0.37, 9, 6, 61)) - 0.5) * 1.8 + 0.5);
    tones.write(float4(here.tone, wide, here.height), at);
    normals.write(float4(n * 0.5 + 0.5, 1), at);
}
