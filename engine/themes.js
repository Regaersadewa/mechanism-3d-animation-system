// engine/themes.js
// Episode Theme & Procedural Background Preset Resolver (Browser + Node ESM compatible)
// Keeps 30% channel DNA (clean cel/outline aesthetic + readable hierarchy) while giving
// every episode a distinct backdrop, palette mood, and contrast-verified UI variables.

export const PATTERN_TYPES = {
    solid: 0,
    radial_studio: 0,
    drafting_grid: 1,
    dot_matrix: 2,
    blueprint_grid: 3,
    tile_grid: 4,
    diagonal_stripes: 5
};

export const THEME_PRESETS = {
    editorial_cream: {
        name: 'editorial_cream',
        isDark: false,
        uiStyle: 'editorial',
        shadowAlpha: 0.22,
        lighting: {
            dir: [0.42, 0.78, 0.46],
            shadowMidTint: [0.78, 0.80, 0.84],
            shadowDeepTint: [0.68, 0.70, 0.75],
            rimColor: '#F6F4EE',
            rimStrength: 0.12
        },
        palette: {
            ground: '#F3F0EA',
            neutral: '#D6D2CA',
            ink: '#25282D',
            outlineInk: '#25282D',
            muted: '#6C717A',
            surface: '#E8E3D9',
            energy: '#E6B94F',
            transmission: '#79B09F',
            control: '#8A97D4',
            accent: '#E8472A'
        },
        background: {
            style: 'radial_studio',
            colorTop: '#F6F3ED',
            colorBottom: '#E6DFD3',
            spotColor: '#FCFBF7',
            spotStrength: 0.14,
            horizonShade: 0.06,
            patternColor: '#5C636E',
            patternOpacity: 0.12,
            patternScale: 56,
            vignette: 0.16,
            grain: 0.016,
            parallax: 0.08,
            frame: true
        },
        subtitlesDefaults: {
            strokeColor: '#F3F0EA',
            textColor: '#25282D',
            activeColor: '#E8472A',
            pillBg: 'none'
        }
    },

    drafting_paper: {
        name: 'drafting_paper',
        isDark: false,
        uiStyle: 'editorial',
        shadowAlpha: 0.24,
        lighting: {
            dir: [0.46, 0.76, 0.45],
            shadowMidTint: [0.78, 0.79, 0.83],
            shadowDeepTint: [0.66, 0.68, 0.74],
            rimColor: '#F7F3E8',
            rimStrength: 0.16
        },
        palette: {
            ground: '#F0ECE3',
            neutral: '#D4CFC4',
            ink: '#23272E',
            outlineInk: '#23272E',
            muted: '#636A75',
            surface: '#E5DFD3',
            energy: '#E5AA3C',
            transmission: '#5BA594',
            control: '#6D7EC2',
            accent: '#E4462A'
        },
        background: {
            style: 'drafting_grid',
            colorTop: '#F5F2EA',
            colorBottom: '#E3DACB',
            spotColor: '#FCF9F1',
            spotStrength: 0.14,
            horizonShade: 0.07,
            patternColor: '#4E5868',
            patternOpacity: 0.24,
            patternScale: 54,
            vignette: 0.20,
            grain: 0.022,
            parallax: 0.14,
            frame: true
        },
        subtitlesDefaults: {
            strokeColor: '#EFEBE2',
            textColor: '#23272E',
            activeColor: '#E4462A',
            pillBg: 'rgba(244, 241, 233, 0.72)'
        }
    },

    blueprint_dark: {
        name: 'blueprint_dark',
        isDark: true,
        uiStyle: 'blueprint',
        shadowAlpha: 0.44,
        lighting: {
            dir: [0.38, 0.74, 0.55],
            shadowMidTint: [0.74, 0.79, 0.88],
            shadowDeepTint: [0.58, 0.65, 0.78],
            rimColor: '#98C4F5',
            rimStrength: 0.28
        },
        palette: {
            ground: '#1B2738',
            neutral: '#53647D',
            ink: '#EDF2F7',
            outlineInk: '#121923',
            muted: '#9AA9BE',
            surface: '#24344A',
            energy: '#F2C14E',
            transmission: '#57C4B0',
            control: '#7BA5F2',
            accent: '#FF6A4A'
        },
        background: {
            style: 'blueprint_grid',
            colorTop: '#243854',
            colorBottom: '#131D2B',
            spotColor: '#365884',
            spotStrength: 0.26,
            horizonShade: 0.12,
            patternColor: '#88BFF8',
            patternOpacity: 0.30,
            patternScale: 52,
            vignette: 0.26,
            grain: 0.020,
            parallax: 0.16,
            frame: true
        },
        subtitlesDefaults: {
            strokeColor: '#16202E',
            textColor: '#EDF2F7',
            activeColor: '#FF6A4A',
            pillBg: 'rgba(20, 30, 44, 0.68)'
        }
    },

    workshop_slate: {
        name: 'workshop_slate',
        isDark: true,
        uiStyle: 'workshop',
        shadowAlpha: 0.46,
        lighting: {
            dir: [-0.40, 0.75, 0.52],
            shadowMidTint: [0.78, 0.77, 0.80],
            shadowDeepTint: [0.62, 0.62, 0.67],
            rimColor: '#F2CFA0',
            rimStrength: 0.26
        },
        palette: {
            ground: '#252930',
            neutral: '#636B77',
            ink: '#F0EEE9',
            outlineInk: '#16191E',
            muted: '#A4ABB6',
            surface: '#313741',
            energy: '#F0B849',
            transmission: '#66BFA8',
            control: '#859BE0',
            accent: '#F25C3B'
        },
        background: {
            style: 'dot_matrix',
            colorTop: '#333A46',
            colorBottom: '#1B1F26',
            spotColor: '#4C5668',
            spotStrength: 0.28,
            horizonShade: 0.14,
            patternColor: '#DCE4F0',
            patternOpacity: 0.28,
            patternScale: 44,
            vignette: 0.28,
            grain: 0.024,
            parallax: 0.15,
            frame: true
        },
        subtitlesDefaults: {
            strokeColor: '#1E2228',
            textColor: '#F0EEE9',
            activeColor: '#F25C3B',
            pillBg: 'rgba(29, 33, 39, 0.70)'
        }
    },

    ceramic_studio: {
        name: 'ceramic_studio',
        isDark: false,
        uiStyle: 'editorial',
        shadowAlpha: 0.22,
        lighting: {
            dir: [0.35, 0.82, 0.45],
            shadowMidTint: [0.77, 0.81, 0.85],
            shadowDeepTint: [0.65, 0.71, 0.77],
            rimColor: '#F2F7FA',
            rimStrength: 0.18
        },
        palette: {
            ground: '#E8EEF0',
            neutral: '#CBD4D9',
            ink: '#1E2933',
            outlineInk: '#1E2933',
            muted: '#5D6E7A',
            surface: '#DCE5E9',
            energy: '#E5B243',
            transmission: '#4DA6A9',
            control: '#6283C4',
            accent: '#E04F33'
        },
        background: {
            style: 'tile_grid',
            colorTop: '#F0F5F7',
            colorBottom: '#D8E3E8',
            spotColor: '#F8FCFE',
            spotStrength: 0.14,
            horizonShade: 0.06,
            patternColor: '#5F798A',
            patternOpacity: 0.24,
            patternScale: 92,
            vignette: 0.18,
            grain: 0.016,
            parallax: 0.12,
            frame: true
        },
        subtitlesDefaults: {
            strokeColor: '#E8EEF0',
            textColor: '#1E2933',
            activeColor: '#E04F33',
            pillBg: 'rgba(239, 244, 246, 0.72)'
        }
    },

    outdoor_sage: {
        name: 'outdoor_sage',
        isDark: false,
        uiStyle: 'workshop',
        shadowAlpha: 0.24,
        lighting: {
            dir: [0.52, 0.72, 0.46],
            shadowMidTint: [0.80, 0.79, 0.76],
            shadowDeepTint: [0.68, 0.67, 0.65],
            rimColor: '#FAF2E1',
            rimStrength: 0.16
        },
        palette: {
            ground: '#EAE5D9',
            neutral: '#CFC9BC',
            ink: '#25282C',
            outlineInk: '#25282C',
            muted: '#6A6962',
            surface: '#DFD9CA',
            energy: '#E0A636',
            transmission: '#549E88',
            control: '#6F82BA',
            accent: '#DC472B'
        },
        background: {
            style: 'diagonal_stripes',
            colorTop: '#F1EEE4',
            colorBottom: '#D8D0BE',
            spotColor: '#F9F6EE',
            spotStrength: 0.14,
            horizonShade: 0.07,
            patternColor: '#6E695B',
            patternOpacity: 0.16,
            patternScale: 64,
            vignette: 0.22,
            grain: 0.024,
            parallax: 0.12,
            frame: true
        },
        subtitlesDefaults: {
            strokeColor: '#EAE5D9',
            textColor: '#25282C',
            activeColor: '#DC472B',
            pillBg: 'rgba(240, 237, 227, 0.72)'
        }
    }
};

export function getThemePreset(themeName) {
    if (typeof themeName === 'string' && themeName in THEME_PRESETS) {
        return THEME_PRESETS[themeName];
    }
    return THEME_PRESETS.editorial_cream;
}

export function resolveTheme(blueprint = {}) {
    const preset = getThemePreset(blueprint.theme);
    const bpPal = blueprint.palette || {};
    const bpBg = blueprint.background || {};

    const palette = {
        ...preset.palette,
        ...bpPal,
        materials: {
            ...(bpPal.materials || {})
        }
    };

    // Keep outline ink dark even when dark themes set UI ink to light
    if (!bpPal.outlineInk) {
        palette.outlineInk = preset.palette.outlineInk || (preset.isDark ? '#141922' : palette.ink);
    }

    const styleName = bpBg.style || preset.background.style || 'radial_studio';
    const hasCustomGroundWithoutBg = !blueprint.theme && !bpBg.colorTop && !bpBg.colorBottom && bpPal.ground;

    const background = {
        ...preset.background,
        ...bpBg,
        style: styleName,
        patternType: PATTERN_TYPES[styleName] ?? 0
    };

    if (hasCustomGroundWithoutBg) {
        background.colorTop = bpPal.ground;
        background.colorBottom = bpPal.ground;
    }

    const bpLighting = blueprint.lighting || {};
    const lighting = {
        ...(preset.lighting || {
            dir: [0.42, 0.78, 0.46],
            shadowMidTint: [0.78, 0.80, 0.84],
            shadowDeepTint: [0.68, 0.70, 0.75],
            rimColor: '#F6F4EE',
            rimStrength: 0.12
        }),
        ...bpLighting
    };

    const bpGrade = blueprint.colorGrade || {};
    const defaultGrade = preset.isDark
        ? { contrast: 1.09, saturation: 1.14, gamma: 1.03, sharpen: 0.38, tint: [1.0, 1.0, 1.01] }
        : { contrast: 1.08, saturation: 1.12, gamma: 1.05, sharpen: 0.38, tint: [1.0, 0.995, 0.985] };
    const colorGrade = {
        ...defaultGrade,
        ...(preset.colorGrade || {}),
        ...bpGrade
    };

    return {
        name: preset.name,
        isDark: typeof blueprint.isDark === 'boolean' ? blueprint.isDark : preset.isDark,
        uiStyle: blueprint.uiStyle || preset.uiStyle || 'editorial',
        shadowAlpha: typeof blueprint.shadowAlpha === 'number' ? blueprint.shadowAlpha : preset.shadowAlpha,
        lighting,
        palette,
        background,
        colorGrade,
        subtitlesDefaults: {
            ...preset.subtitlesDefaults
        }
    };
}
