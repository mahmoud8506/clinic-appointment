# Release build: signed with the repo's stable key, minified, arm64 only.
p = 'android/app/build.gradle'
s = open(p).read()
if 'clinicRelease' not in s:
    s += """

android {
    signingConfigs {
        clinicRelease {
            storeFile file('../../signing/clinic.keystore')
            storePassword 'clinicApp2026'
            keyAlias 'clinic'
            keyPassword 'clinicApp2026'
        }
    }
    defaultConfig {
        ndk { abiFilters 'arm64-v8a' }
    }
    buildTypes {
        release {
            signingConfig signingConfigs.clinicRelease
            minifyEnabled true
            shrinkResources true
        }
    }
}
"""
    open(p, 'w').write(s)
print('patched', 'clinicRelease' in open(p).read())
