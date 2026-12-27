import base64, glob, os
files = sorted(glob.glob('patch/*.b64'), key=lambda p: int(os.path.basename(p).split('.')[0]))
data = b''.join(base64.urlsafe_b64decode(open(f, 'rb').read()) for f in files)
open('/tmp/fix.tgz', 'wb').write(data)
print('decoded', len(files), 'chunks', len(data), 'bytes')
