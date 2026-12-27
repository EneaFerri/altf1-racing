#include <metal_stdlib>
#include <RealityKit/RealityKit.h>
using namespace metal;

// The car's own finishes (`CarFinish.swift`, `CarTyres.swift`, 01_docs/macos.md#car), drawn from where
// each point is on its part (its model position, m): sharp at any distance. What is printed on the
// Ferrari comes from a sheet (`CarDecals.swift`), laid over them.

static float grain(float3 p) {
    int3 i = int3(floor(p));
    uint h = uint(i.x) * 374761393u + uint(i.y) * 668265263u + uint(i.z) * 2246822519u;
    h = (h ^ (h >> 13)) * 1274126177u;
    return float((h ^ (h >> 16)) & 0xFFFFu) / 65535;
}

/// 1 on a line `half` wide each side of 0, its edges as soft as a pixel.
static float line(float d, float wide) {
    float w = fwidth(d) + 1e-5;
    return 1 - smoothstep(wide - w * 0.5, wide + w * 0.5, abs(d));
}

static float above(float d) {
    float w = fwidth(d) + 1e-5;
    return smoothstep(-w * 0.5, w * 0.5, d);
}

/// Carbon fibre's twill: bundles over and under each other, in the plane the part faces most. Its
/// shade 0…1; evened out where a bundle is less than a pixel.
static float twill(float3 p, float3 n) {
    float3 a = abs(n);
    float2 q = a.y >= a.x && a.y >= a.z ? p.xz : a.x >= a.z ? p.zy : p.xy;
    q /= 0.0045;
    float fine = max(fwidth(q.x), fwidth(q.y));
    float2 cell = floor(q), at = fract(q) - 0.5;
    bool over = fract((cell.x + cell.y) / 4) < 0.5;
    float bundle = over ? 1 - at.x * at.x * 2.6 : 0.42 - at.y * at.y * 0.9;
    return mix(bundle, 0.55, smoothstep(0.25, 0.8, fine));
}

static void lacquered(realitykit::surface_parameters params, float3 colour, float metal, float rough, float coat) {
    auto s = params.surface();
    s.set_base_color(half3(colour));
    s.set_metallic(half(metal));
    s.set_roughness(half(rough));
    s.set_clearcoat(half(coat));
    s.set_clearcoat_roughness(0.05h);
}

/// The model's own normal, from how its positions run across the screen (the meshes carry no tangents).
static float3 facing(float3 p) { return normalize(cross(dfdx(p), dfdy(p))); }

/// The marks printed over `colour`, blended as painted, not as light; how much they cover in w.
static float4 printed(realitykit::surface_parameters params, float3 colour) {
    constexpr sampler sheet(filter::linear, mip_filter::linear, address::clamp_to_edge, max_anisotropy(16));
    float4 mark = float4(params.textures().base_color().sample(sheet, params.geometry().uv0()));
    return float4(pow(mark.rgb + pow(colour, 1 / 2.2) * (1 - mark.a), 2.2), mark.a);
}

/// The custom value: how glossy its lacquer is; whether marks are printed on it.
[[visible]] void carbonSurface(realitykit::surface_parameters params) {
    float3 p = params.geometry().model_position();
    float weave = twill(p, facing(p));
    float2 custom = params.uniforms().custom_parameter().xy;
    float3 colour = float3(0.012 + 0.034 * weave);
    float rough = 0.5 - 0.2 * weave, metal = 0.1;
    if (custom.y > 0.5) {
        float4 mark = printed(params, colour);
        colour = mark.rgb;
        rough = mix(rough, 0.36, mark.a);
        metal = mix(metal, 0.0, mark.a);
    }
    lacquered(params, colour, metal, rough, custom.x);
}

/// The smaller of two, eased over `soft` where they meet.
static float least(float a, float b, float soft) {
    float h = saturate(0.5 + 0.5 * (b - a) / soft);
    return mix(b, a, h) - soft * h * (1 - h);
}

/// A curve through (z, y) points, its corners eased `soft` m either side.
static float along(float z, constant float2* at, int count, float soft) {
    float sum = 0;
    for (int k = -2; k <= 2; k++) {
        float q = z + soft * k * 0.5;
        float y = at[0].y;
        for (int i = 1; i < count; i++) y = mix(y, at[i].y, saturate((q - at[i - 1].x) / (at[i].x - at[i - 1].x)));
        sum += y;
    }
    return sum / 5;
}

/// How far `p` is outside a closed outline (negative: within it), as in its own units.
static float outside(float2 p, constant float2* at, int count) {
    float near = 1e9, side = 1;
    for (int i = 0, k = count - 1; i < count; k = i++) {
        float2 edge = at[k] - at[i], to = p - at[i];
        near = min(near, length_squared(to - edge * saturate(dot(to, edge) / dot(edge, edge))));
        bool3 way = bool3(p.y >= at[i].y, p.y < at[k].y, edge.x * to.y > edge.y * to.x);
        if (all(way) || !any(way)) side = -side;
    }
    return side * sqrt(near);
}

// Where the paint ends and bare carbon begins, low on the nose and the cockpit, then on the sidepods
// from their mouth to the tail (z, y); and the second colour's edge seen from above, its right half
// (x, z): as measured on the car.
constant float2 noseFoot[] = { {-2.9, 0.246}, {-2.72, 0.268}, {-2.421, 0.361}, {-2.309, 0.392}, {-2.039, 0.457}, {-1.368, 0.518}, {-1.151, 0.526}, {-0.72, 0.533} };
constant float2 podFoot[] = { {-0.522, 0.632}, {-0.441, 0.529}, {-0.323, 0.441}, {-0.177, 0.368}, {-0.02, 0.288}, {0.174, 0.247}, {0.98, 0.258}, {1.093, 0.358}, {1.185, 0.447}, {1.278, 0.51}, {1.371, 0.526}, {1.7, 0.52} };
constant float2 deck[] = {
    {-0.2, -1.031}, {0.1, -1.031}, {0.15, -1.018}, {0.176, -0.985}, {0.194, -0.93}, {0.231, -0.72}, {0.274, -0.613}, {0.34, -0.422}, {0.385, -0.259}, {0.416, -0.096},
    {0.423, 0.05}, {0.42, 0.21}, {0.4, 0.4}, {0.365, 0.56}, {0.332, 0.72}, {0.262, 0.87}, {0.16, 0.935}, {0.1, 1.0}, {0.07, 1.3}, {-0.2, 1.3},
};
// The openings, their right halves: the cockpit's (x, z), the sidepod's mouth and the airbox's (x, y);
// the window through the roll hoop (z, y).
constant float2 cockpit[] = { {-0.01, -0.724}, {0.055, -0.715}, {0.112, -0.695}, {0.15, -0.662}, {0.172, -0.632}, {0.18, -0.59}, {0.176, -0.51}, {0.163, -0.41}, {0.157, -0.29}, {0.157, -0.02}, {0.147, 0.013}, {0.119, 0.038}, {0.08, 0.05}, {-0.01, 0.054} };
constant float2 podMouth[] = { {0.268, 0.442}, {0.335, 0.455}, {0.41, 0.518}, {0.5, 0.542}, {0.582, 0.532}, {0.61, 0.565}, {0.588, 0.61}, {0.42, 0.618}, {0.268, 0.614} };
constant float2 airMouth[] = { {-0.01, 0.904}, {0.056, 0.903}, {0.065, 0.916}, {0.05, 0.96}, {0.033, 1.013}, {-0.01, 1.024} };
constant float2 rollWindow[] = { {0.188, 0.891}, {0.252, 0.894}, {0.285, 0.868}, {0.304, 0.844}, {0.311, 0.812}, {0.293, 0.777}, {0.188, 0.773} };

/// Noise running on smoothly from cell to cell.
static float drift(float3 p) {
    float3 i = floor(p), f = p - i;
    f = f * f * (3 - 2 * f);
    float4 low = float4(grain(i), grain(i + float3(1, 0, 0)), grain(i + float3(0, 1, 0)), grain(i + float3(1, 1, 0)));
    float4 high = float4(grain(i + float3(0, 0, 1)), grain(i + float3(1, 0, 1)), grain(i + float3(0, 1, 1)), grain(i + float3(1, 1, 1)));
    float4 mid = mix(low, high, f.z);
    return mix(mix(mid.x, mid.y, f.x), mix(mid.z, mid.w, f.x), f.y);
}

/// How hard the body was hit at `p`, 0…1, from `CarWounds.marks`: two bits each for its left flank, its
/// right, its nose, its tail.
static float struck(float3 p, int marks) {
    float4 level = float4(marks & 3, (marks >> 2) & 3, (marks >> 4) & 3, (marks >> 6) & 3) / 3;
    float flank = (p.x < 0 ? level.x : level.y) * smoothstep(0.3, 0.62, abs(p.x) + (p.z > 0.9 ? (p.z - 0.9) * 0.3 : 0)) * smoothstep(-0.75, -0.55, p.z);
    float nose = level.z * smoothstep(-2.15, -2.55, p.z), tail = level.w * smoothstep(1.25, 1.6, p.z);
    return max(flank, max(nose, tail));
}

/// How far the body is crushed in at `p` (m).
static float crushed(float3 p, int marks) {
    float hit = struck(p, marks);
    float folds = drift(p * float3(5, 8, 5) + 3.7) * 0.7 + drift(p * float3(11, 15, 11)) * 0.3;
    return max(0.0, hit - 0.34) * 1.5 * (0.012 + 0.09 * folds * folds);
}

/// The body dented where it was hit, its normals with it.
[[visible]] void carDents(realitykit::geometry_parameters params) {
    int marks = int(params.uniforms().custom_parameter().w + 0.5) / 16;
    if (marks == 0) return;
    float3 p = params.geometry().model_position();
    float3 n = params.geometry().normal();
    float deep = crushed(p, marks);
    if (deep <= 0) return;
    const float e = 0.012;
    float3 slope = float3(crushed(p + float3(e, 0, 0), marks), crushed(p + float3(0, e, 0), marks), crushed(p + float3(0, 0, e), marks)) - deep;
    slope /= e;
    params.geometry().set_model_position_offset(-n * deep);
    params.geometry().set_normal(normalize(n + (slope - n * dot(slope, n)) * 0.9));
}

/// The paint. The tint: the team's colour; the custom value: its second colour (xyz), and what is
/// painted (w: 0 a small part, 1 the body, 2 the helmet, 3 the rear wing, 4 the front endplates; 8 more
/// on a car with marks, whose wings are bare carbon; 16 times its scrapes, `struck`). The custom texture: the
/// race number.
[[visible]] void carPaint(realitykit::surface_parameters params) {
    constexpr sampler ink(filter::linear, mip_filter::linear, address::clamp_to_zero);
    float3 p = params.geometry().model_position();
    float3 n = facing(p);
    float3 body = float3(params.material_constants().base_color_tint());
    float4 second = params.uniforms().custom_parameter();
    int part = int(second.w + 0.5);
    int marks = part / 16;
    part %= 16;
    bool marked = part >= 8;
    part %= 8;
    float3 colour = body;
    float x = abs(p.x);
    float metal = 0.08, rough = 0.34, coat = 0.9;

    if (part == 2) {
        // The helmet: a stripe over the crown opening towards the back, and the jaw, its edge climbing
        // to the back: both point the way it looks.
        float stripe = x - mix(0.012, 0.046, saturate((p.z + 0.12) / 0.26));
        float jaw = p.y - (-0.05 + 0.42 * max(p.z + 0.02, 0.0));
        colour = mix(colour, second.xyz, max(above(-stripe) * above(p.y), above(-jaw)));
        colour = mix(colour, float3(0.02), max(line(stripe, 0.0045) * above(p.y), line(jaw, 0.004)));
        lacquered(params, colour, 0.1, 0.22, 1);
        return;
    }
    if (part >= 3) {
        // The wings: bare carbon, a panel of the team's colour across the flaps, a strip in three on
        // the endplates (their meshes stand round their pivots, `CarBody.pivot`).
        float weave = twill(p, n);
        float3 carbon = float3(0.012 + 0.034 * weave);
        float painted, third;
        if (part == 3) {
            float plate = above(x - 0.53);
            painted = mix(above(0.4 - x) * above(p.z - 0.42), above(p.y - 0.31), plate);
            third = plate * (p.z - 0.17) / 0.51;
        } else {
            painted = above(p.y - 0.022) * above(0.05 - p.y) * above(p.z + 0.0) * above(0.42 - p.z);
            third = p.z / 0.42;
        }
        colour = third > 0.333 && third < 0.667 ? second.xyz : body;
        if (marked) {
            float4 mark = printed(params, carbon);
            colour = mark.rgb;
            painted = mark.a;
        }
        lacquered(params, mix(carbon, colour, painted), mix(0.1, metal, painted), mix(0.5 - 0.2 * weave, rough, painted), 0.7);
        return;
    }
    // Flakes in the paint, seen from close by.
    float near = 1 - smoothstep(0.12, 0.45, length(fwidth(p)) / 0.0012);
    colour *= 1 + (grain(p / 0.0012) - 0.5) * 0.14 * near;

    if (part == 1) {
        // The second colour ahead of the cockpit, round it, up the airbox and over the cover, down to a
        // line that sweeps up into a slant across the fin; a line of the first inside its edge.
        if (p.y > 0.6 && p.z < 1.32) {
            float slant = (p.y - 0.751 - 1.034 * (p.z - 1.016)) / 1.439;
            float edge = least(-outside(float2(x, p.z), deck, 20), slant, 0.04);
            colour = mix(colour, second.xyz, above(edge));
            colour = mix(colour, body, line(edge - 0.0145, 0.0034));
        }

        // The number, leaning forward: on the nose, read from ahead, and on both sides of the fin.
        bool fin = p.z > 0;
        float2 at = fin ? float2(0.5 - sign(p.x) * (p.z - 1.425) / 0.35, (0.913 - p.y) / 0.18) : float2(0.5 - p.x / 0.25, (-1.568 - p.z) / 0.188);
        float2 across = dfdx(at), up = dfdy(at);
        if (all(at > 0) && all(at < 1) && (!fin || p.y > 0.7)) {
            float printed = params.textures().custom().sample(ink, at, gradient2d(across, up)).r;
            float3 inked = dot(colour, float3(0.3, 0.6, 0.1)) > 0.3 ? float3(0.015) : float3(0.9);
            colour = mix(colour, inked, printed);
        }

        if (marked) {
            float4 mark = printed(params, colour);
            colour = mark.rgb;
        }

        // Bare carbon below: the nose's underside, the lip and the foot of the sidepods, up over the tail.
        float foot = p.z < -0.72 ? along(p.z, noseFoot, 8, 0.05) : along(p.z, podFoot, 12, 0.04);
        float low = above(foot - p.y);
        // Inside the cockpit, the sidepods' mouths, the airbox and the window through the roll hoop.
        float inside = 1;
        if (p.z < 0.07) {
            inside = p.z > -0.74 && x < 0.2 ? outside(float2(x, p.z), cockpit, 14) : 1;
            if (p.z < -0.3 && x > 0.25) inside = min(inside, outside(float2(x, p.y), podMouth, 9));
        } else if (p.z < 0.33 && p.y > 0.75) {
            inside = min(outside(p.zy, rollWindow, 7), p.z < 0.2 ? outside(float2(x, p.y), airMouth, 6) : 1);
        }
        low = max(low, above(0.0025 - inside));
        if (low > 0) {
            float weave = twill(p, n);
            colour = mix(colour, float3(0.012 + 0.034 * weave), low);
            rough = mix(rough, 0.45, low);
        }
        float hit = marks > 0 ? struck(p, marks) : 0;
        if (hit > 0) {
            // Scraped: long scores along the car, down to the primer, then to torn carbon; the grey of
            // what it hit rubbed in.
            float scores = drift(p * float3(90, 210, 3.1)) * 0.6 + drift(p * float3(35, 60, 1.3) + 9) * 0.4;
            float patch = drift(p * float3(7, 11, 4) + 21);
            float worn = above(scores + (patch - 0.5) * 0.5 - (1.02 - 0.5 * hit));
            float bare = above(scores + (patch - 0.5) * 0.9 - (1.16 - 0.5 * hit));
            float rubbed = smoothstep(0.35, 0.8, patch) * hit * (0.3 + 0.5 * scores);
            colour = mix(colour, float3(0.17, 0.165, 0.155), rubbed * 0.7);
            colour = mix(colour, float3(0.42, 0.41, 0.39), worn * 0.85);
            colour = mix(colour, float3(0.014 + 0.03 * twill(p, n)), bare);
            rough = mix(rough, 0.7, max(rubbed, max(worn, bare)));
            coat *= 1 - 0.9 * max(rubbed, max(worn, bare));
        }
        // The gaps between the panels, their fasteners.
        float gaps = max(line(p.z + 2.52, 0.0013), max(line(p.z + 1.06, 0.0015), line(p.z - 1.13 + (p.y - 0.6) * 0.3, 0.0013) * above(p.y - 0.3)));
        gaps = max(gaps, line(p.z - 0.37 + (p.y - 0.8) * 0.3, 0.0013) * above(p.y - 0.665));
        gaps = max(gaps, line(p.y - 0.47 + (p.z - 0.4) * 0.16, 0.0012) * above(p.z - 0.33) * above(1.13 - p.z) * above(x - 0.3));
        float bolts = 0;
        for (float z : { -1.09f, -1.03f, 0.35f, 1.1f }) bolts = max(bolts, above(0.004 - length(float2(p.z - z, (fract(p.y / 0.085) - 0.5) * 0.085))));
        if (p.z > 0.33 && p.z < 1.13 && x > 0.3) {
            bolts = max(bolts, above(0.004 - length(float2((fract(p.z / 0.16) - 0.5) * 0.16, p.y - 0.482 + (p.z - 0.4) * 0.16))));
        }
        colour = mix(colour, float3(0.012), gaps * 0.8);
        colour = mix(colour, float3(0.32), bolts * 0.8 * near);
        // Road dirt thrown up along the flanks.
        float dirt = smoothstep(0.42, 0.12, p.y) * (0.05 + 0.1 * grain(p / float3(0.02, 0.012, 0.05)));
        colour = mix(colour, float3(0.05, 0.045, 0.04), dirt);
        rough += dirt * 0.4;
    } else if (marked) {
        colour = printed(params, colour).rgb;
    }
    lacquered(params, colour, metal, rough, coat);
}

/// A tyre's rubber (`CarTyres.rubber`). The custom value: its radius, half its width (m), how many
/// pitches of its design go round it (0 a slick; negative: against the angle), 1 when it turns too fast
/// to see them apart. The custom texture: one pitch of the design, its slopes and height.
[[visible]] void tyreRubber(realitykit::surface_parameters params) {
    float3 p = params.geometry().model_position();
    float4 tyre = params.uniforms().custom_parameter();
    float r = length(p.yz);
    float tread = smoothstep(tyre.x * 0.972, tyre.x * 0.992, r);
    float fine = max(fwidth(p.x), fwidth(r));
    // The tread, scrubbed grey in bands round it; the shoulders and the walls blacker.
    float lane = p.x / 0.018;
    float bands = mix(grain(float3(lane, 5, 1)), grain(float3(lane + 1, 5, 1)), smoothstep(0.0, 1.0, fract(lane)));
    float speck = grain(p / 0.0028);
    float seen = (1 - smoothstep(0.0012, 0.006, fine)) * (1 - tyre.w * 0.8);
    float shade = mix(0.0135, 0.034 + 0.01 * (bands - 0.5) + 0.012 * (speck - 0.5) * seen, tread);
    float rough = mix(0.62, 0.86, tread);
    // The walls' moulded rings.
    shade *= 1 - (1 - tread) * 0.25 * line(fract(r / 0.006) - 0.5, 0.12) * (1 - smoothstep(0.0008, 0.0025, fine));

    auto s = params.surface();
    if (abs(tyre.z) > 0.5 && r > tyre.x * 0.955) {
        constexpr sampler design(filter::linear, mip_filter::linear, s_address::clamp_to_edge, t_address::repeat, max_anisotropy(16));
        auto grooves = params.textures().custom();
        float turn = atan2(p.y, p.z) / (2 * M_PI_F) * tyre.z;
        // Down the image is back round the design; its slope has no seam where the angle has.
        float2 at = float2(0.5 + p.x / tyre.y / 2, -turn);
        float2 dx = float2(dfdx(at.x), 0), dy = float2(dfdy(at.x), 0);
        float scale = -tyre.z / (2 * M_PI_F * r * r);
        dx.y = (p.z * dfdx(p.y) - p.y * dfdx(p.z)) * scale;
        dy.y = (p.z * dfdy(p.y) - p.y * dfdy(p.z)) * scale;
        float3 cut = float3(grooves.sample(design, at, gradient2d(dx, dy)).rgb);
        if (tyre.w > 0.5) {
            // Turning fast: what goes by, all at once.
            cut = 0;
            for (int k = 0; k < 8; k++) cut += float3(grooves.sample(design, float2(at.x, k / 8.0), gradient2d(dx, dy)).rgb) / 8;
        }
        float2 slope = (cut.rg - 0.5) * 2.5 * float2(1, sign(tyre.z));
        float low = 1 - saturate(cut.b / 0.9);
        // New rubber, hardly scrubbed, dark down in the grooves.
        shade = mix(0.021 + 0.004 * (speck - 0.5) * seen, 0.004, low);
        rough = mix(0.56, 0.9, low);
        // The mesh's tangent runs round the tyre, its bitangent towards −x.
        s.set_normal(normalize(float3(-slope.y, slope.x, 1)));
        s.set_ambient_occlusion(half(1 - 0.75 * low));
    }
    s.set_base_color(half3(half(shade)));
    s.set_metallic(0.0h);
    s.set_roughness(half(rough));
    s.set_specular(0.35h);
}
