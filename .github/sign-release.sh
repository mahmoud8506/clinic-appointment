#!/usr/bin/env bash
# Release build: minified, shrunk, signed with the repo's stable key.
python3 - <<'PY'
p = 'android/app/build.gradle'
s = open(p).read()
if 'signingConfigs' not in s:
    s = s.replace('android {', """android {
    signingConfigs {
        release {
            storeFile file('../../signing/clinic.keystore')
            storePassword 'clinicApp2026'
            keyAlias 'clinic'
            keyPassword 'clinicApp2026'
        }
    }
""", 1)
s = s.replace('''release {
            minifyEnabled false''', '''release {
            signingConfig signingConfigs.release
            minifyEnabled true
            shrinkResources true''')
open(p, 'w').write(s)
print('signing configured')
PY
grep -n "minifyEnabled" android/app/build.gradle
