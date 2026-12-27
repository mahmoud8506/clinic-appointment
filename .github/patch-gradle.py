import re
p = 'android/app/build.gradle'
s = open(p).read()
s = re.sub(r'release \{[^}]*minifyEnabled false',
           """release {
            signingConfig signingConfigs.release
            minifyEnabled true
            shrinkResources true""",
           s, count=1)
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
open(p, 'w').write(s)
print('patched')
