#include <metal_stdlib>
using namespace metal;

// The film pass (`RaceFilm.swift`, 01_docs/macos.md#film): the frame RealityKit drew, finished like a
// camera's. Everything works in linear light, on the scene's colour and depth.

/// A car's box, inside which nothing is smeared by the camera's own motion.
struct FilmCar {
    float4 place;  // its middle on the road (x, y, z), its heading
    float4 lean;   // the slope of the road under it along its way (x) and across it, up to its right (y)
};

struct FilmFrame {
    float4x4 clipToWorld;
    float4x4 worldToClip;
    /// The last frame's, moved to one shutter ago.
    float4x4 beforeToClip;
    float4 eye;        // the camera (xyz), the time (w)
    float4 sun;        // towards the sun (xyz), how strongly it warms the haze (w)
    float4 haze;       // the haze's colour (rgb), its density per metre (a)
    float4 grade;      // contrast, saturation, vignette, bloom
    float4 look;       // occlusion, shutter (0: no blur), grain, the haze's fall-off with height (1/m)
    float4 lens;       // the projection's scale across and up, the ground's height (m)
    uint cars;
    uint samples;
    uint2 size;
    FilmCar car[20];
};

/// Half its width, its height, how far it reaches ahead and behind (m).
constant float4 carBox = float4(1.08, 1.32, 3.0, 2.6);

static float3 worldAt(constant FilmFrame &f, float2 uv, float depth) {
    float4 p = f.clipToWorld * float4(uv.x * 2 - 1, 1 - uv.y * 2, depth, 1);
    return p.xyz / p.w;
}

static bool inCar(constant FilmFrame &f, float3 p) {
    for (uint i = 0; i < f.cars; i++) {
        float3 d = p - f.car[i].place.xyz;
        if (dot(d, d) > 16) continue;
        float c = cos(f.car[i].place.w), s = sin(f.car[i].place.w);
        // The car's own axes: across it, and along it.
        float2 local = float2(d.x * c - d.z * s, d.x * s + d.z * c);
        float up = d.y + local.y * f.car[i].lean.x - local.x * f.car[i].lean.y;
        if (abs(local.x) < carBox.x && local.y > -carBox.z && local.y < carBox.w && up > 0.05 && up < carBox.y) return true;
    }
    return false;
}

/// Half size: how far each point moved across the frame while the shutter was open (rg, in uv), how
/// open it is to the sky (b: 1 open, 0 shut in), its distance (a).
kernel void filmGather(texture2d<float, access::write> out [[texture(0)]],
                       depth2d<float, access::sample> depth [[texture(1)]],
                       constant FilmFrame &f [[buffer(0)]],
                       uint2 at [[thread_position_in_grid]]) {
    constexpr sampler near(filter::nearest, address::clamp_to_edge);
    float2 size = float2(out.get_width(), out.get_height());
    float2 uv = (float2(at) + 0.5) / size;
    float z = depth.sample(near, uv);
    if (z <= 0) {
        out.write(float4(0, 0, 1, 1e5), at);
        return;
    }
    float3 p = worldAt(f, uv, z);
    float away = distance(p, f.eye.xyz);

    float2 moved = 0;
    if (f.look.y > 0 && !inCar(f, p)) {
        float4 was = f.beforeToClip * float4(p, 1);
        if (was.w > 0.05) {
            float2 before = float2(was.x / was.w * 0.5 + 0.5, 0.5 - was.y / was.w * 0.5);
            moved = uv - before;
            float most = 0.06;
            float length = metal::length(moved);
            if (length > most) moved *= most / length;
        }
    }

    float open = 1;
    if (f.look.x > 0 && away < 160) {
        // The surface's normal, from the nearer neighbours on either side (no halos at edges).
        float2 px = 1 / size;
        float3 r = worldAt(f, uv + float2(px.x, 0), depth.sample(near, uv + float2(px.x, 0)));
        float3 l = worldAt(f, uv - float2(px.x, 0), depth.sample(near, uv - float2(px.x, 0)));
        float3 d = worldAt(f, uv + float2(0, px.y), depth.sample(near, uv + float2(0, px.y)));
        float3 u = worldAt(f, uv - float2(0, px.y), depth.sample(near, uv - float2(0, px.y)));
        float3 dx = distance_squared(r, p) < distance_squared(l, p) ? r - p : p - l;
        float3 dy = distance_squared(d, p) < distance_squared(u, p) ? d - p : p - u;
        float3 n = normalize(cross(dy, dx));
        if (dot(n, f.eye.xyz - p) < 0) n = -n;
        // Points round it within reach, in a turned spiral: how much stands above its own plane.
        float reach = clamp(away * 0.05, 0.35, 1.6);
        float turn = fract(52.9829189 * fract(dot(float2(at), float2(0.06711056, 0.00583715)))) * 2 * M_PI_F;
        float2 spread = f.lens.xy * reach * 0.5 / max(away, 0.3);
        float shut = 0;
        const int count = 12;
        for (int i = 0; i < count; i++) {
            float k = (i + 0.5) / count;
            float a = turn + i * 2.399963;
            float2 q = uv + float2(cos(a), sin(a)) * spread * sqrt(k);
            float qz = depth.sample(near, q);
            if (qz <= 0) continue;
            float3 v = worldAt(f, q, qz) - p;
            float far = dot(v, v);
            float over = max(0.0, dot(v, n) - 0.02 - away * 0.0015);
            shut += over / (far + 0.01) * smoothstep(reach * reach * 4, 0.0, far) * reach;
        }
        open = clamp(1 - shut * 2.2 / count, 0.0, 1.0);
        open = mix(open, 1.0, smoothstep(90.0, 160.0, away));
    }
    out.write(float4(moved, open, away), at);
}

/// The occlusion smoothed over its noise, across surfaces at the same distance only.
kernel void filmSmooth(texture2d<float, access::write> out [[texture(0)]],
                       texture2d<float, access::read> in [[texture(1)]],
                       uint2 at [[thread_position_in_grid]]) {
    int2 last = int2(in.get_width(), in.get_height()) - 1;
    float4 here = in.read(at);
    float sum = 0, weight = 0;
    for (int y = -2; y <= 2; y++) {
        for (int x = -2; x <= 2; x++) {
            float4 c = in.read(uint2(clamp(int2(at) + int2(x, y), int2(0), last)));
            float w = exp(-abs(c.a - here.a) / (0.02 * here.a + 0.05) * 2);
            sum += c.b * w;
            weight += w;
        }
    }
    out.write(float4(here.rg, sum / weight, here.a), at);
}

/// A quarter size: what is bright enough to glow in the lens.
kernel void filmBright(texture2d<float, access::write> out [[texture(0)]],
                       texture2d<float, access::sample> colour [[texture(1)]],
                       constant FilmFrame &f [[buffer(0)]],
                       uint2 at [[thread_position_in_grid]]) {
    constexpr sampler soft(filter::linear, address::clamp_to_edge);
    float2 px = 1 / float2(out.get_width(), out.get_height());
    float2 uv = (float2(at) + 0.5) * px;
    float3 c = 0;
    for (int i = 0; i < 4; i++) {
        float2 o = float2(i % 2 ? 0.25 : -0.25, i / 2 ? 0.25 : -0.25) * px;
        c += min(colour.sample(soft, uv + o).rgb, 4.0) / 4;
    }
    float bright = max(c.r, max(c.g, c.b));
    out.write(float4(c * smoothstep(0.75, 1.0, bright), 1), at);
}

/// The frame finished: smeared by the camera's motion, shaded in its corners, hazy with distance,
/// glowing where it is bright, graded.
kernel void filmFinish(texture2d<float, access::write> out [[texture(0)]],
                       texture2d<float, access::sample> colour [[texture(1)]],
                       depth2d<float, access::sample> depth [[texture(2)]],
                       texture2d<float, access::sample> gathered [[texture(3)]],
                       texture2d<float, access::sample> glow [[texture(4)]],
                       texture2d<float, access::sample> glowWide [[texture(5)]],
                       constant FilmFrame &f [[buffer(0)]],
                       uint2 at [[thread_position_in_grid]]) {
    constexpr sampler soft(filter::linear, address::clamp_to_edge);
    constexpr sampler near(filter::nearest, address::clamp_to_edge);
    float2 size = float2(f.size);
    float2 uv = (float2(at) + 0.5) / size;
    float4 source = colour.sample(near, uv);
    float3 c = source.rgb;
    float z = depth.sample(near, uv);
    float noise = fract(52.9829189 * fract(dot(float2(at) + fract(f.eye.w * 7.13) * 64, float2(0.06711056, 0.00583715))));

    float open = 1;
    if (f.samples > 0) {
        float4 g = gathered.sample(near, uv);
        open = gathered.sample(soft, uv).b;
        float smear = length(g.rg * size);
        if (smear > 1.5) {
            float3 sum = c;
            float weight = 1;
            for (uint i = 0; i < f.samples; i++) {
                float k = (float(i) + noise) / float(f.samples) - 0.5;
                float2 q = uv + g.rg * k;
                // Nothing that keeps still in the frame (a car) runs into what moves.
                float4 there = gathered.sample(near, q);
                float w = length(there.rg) > length(g.rg) * 0.25 ? 1.0 : 0.0;
                sum += colour.sample(soft, q).rgb * w;
                weight += w;
            }
            c = sum / weight;
        }
    }
    c *= mix(1.0, open, f.look.x);

    float2 toEdge = uv - 0.5;
    if (z > 0) {
        float3 p = worldAt(f, uv, z);
        float3 ray = p - f.eye.xyz;
        float away = length(ray);
        // Thinner higher up: the mean density along the way there.
        float rise = max(0.0, (p.y + f.eye.y) * 0.5 - f.lens.z);
        float thick = 1 - exp(-away * f.haze.w * exp(-rise * f.look.w));
        float towards = pow(saturate(dot(ray / max(away, 0.01), f.sun.xyz)), 5.0);
        float3 air = f.haze.rgb + float3(1.0, 0.72, 0.42) * towards * f.sun.w;
        c = mix(c, air, thick);
    }
    if (f.grade.w > 0) c += (glow.sample(soft, uv).rgb * 0.6 + glowWide.sample(soft, uv).rgb * 0.4) * f.grade.w;

    // The grade: saturation about its brightness, contrast about mid grey, the lens' darker corners.
    float grey = dot(c, float3(0.2126, 0.7152, 0.0722));
    c = max(0.0, mix(float3(grey), c, f.grade.y));
    c = pow(c / 0.18, float3(f.grade.x)) * 0.18;
    c *= 1 - f.grade.z * smoothstep(0.1, 0.55, dot(toEdge, toEdge) * 1.35);
    c += (noise - 0.5) * f.look.z * (0.25 + grey);
    out.write(float4(max(c, 0.0), source.a), at);
}
