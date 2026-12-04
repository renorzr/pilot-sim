#!/usr/bin/env python3
"""Certbot hooks using an existing Aliyun CLI profile; never export its keys.

Install with a root-owned site.json next to this script. That file contains only
domain, zone and bucket. Certbot invokes auth/cleanup/deploy on the DNS manager.
"""
import json
import os
import pathlib
import subprocess
import sys
import tempfile
import time
import xml.etree.ElementTree as ET

ROOT = pathlib.Path(__file__).resolve().parent


def api(product, action, *args):
    result = subprocess.run(
        ['aliyun', product, action, '--region', 'cn-hangzhou', *args],
        capture_output=True, text=True, timeout=90,
    )
    if result.returncode:
        # API diagnostics may contain request bodies. Keep certificates and keys
        # out of cron/Certbot output, even if the cloud API rejects an upload.
        raise RuntimeError(f'{product} {action} failed (exit {result.returncode})')
    return json.loads(result.stdout) if result.stdout.strip() and product != 'ossutil' else {}


def main():
    config = json.loads((ROOT / 'site.json').read_text())
    domain, zone, bucket = (config[k] for k in ('domain', 'zone', 'bucket'))
    assert domain.endswith('.' + zone)
    action = sys.argv[1]
    challenge = '_acme-challenge.' + domain[:-(len(zone) + 1)]
    state = ROOT / 'challenge.json'
    if action in ('auth', 'cleanup'):
        assert os.environ['CERTBOT_DOMAIN'] == domain
        validation = os.environ['CERTBOT_VALIDATION']
    if action == 'auth':
        result = api('alidns', 'AddDomainRecord', '--DomainName', zone,
                     '--RR', challenge, '--Type', 'TXT', '--Value', validation,
                     '--TTL', '600')
        state.write_text(json.dumps({'id': result['RecordId'], 'value': validation}))
        state.chmod(0o600)
        # Check authoritative DNS and recursive resolvers used by ACME.
        end = time.monotonic() + 240
        while time.monotonic() < end:
            observed = []
            for server in ('dns7.hichina.com', 'dns8.hichina.com', '1.1.1.1', '8.8.8.8'):
                r = subprocess.run(['dig', '@' + server, challenge + '.' + zone,
                                    'TXT', '+short', '+time=3', '+tries=1'],
                                   capture_output=True, text=True, timeout=8)
                observed.append(validation in r.stdout)
            if all(observed):
                print('ACME TXT visible on authoritative and recursive DNS', flush=True)
                return
            time.sleep(10)
        raise RuntimeError('ACME TXT propagation timed out')
    elif action == 'cleanup':
        if not state.exists():
            return
        saved = json.loads(state.read_text())
        assert saved['value'] == validation
        record = api('alidns', 'DescribeDomainRecordInfo', '--RecordId', saved['id'])
        assert record['DomainName'] == zone and record['RR'] == challenge
        assert record['Type'] == 'TXT' and record['Value'] == validation
        api('alidns', 'DeleteDomainRecord', '--RecordId', saved['id'])
        state.unlink()
        print('Removed only this certificate challenge TXT', flush=True)
    elif action == 'deploy':
        lineage = pathlib.Path(os.environ['RENEWED_LINEAGE']).resolve()
        expected = pathlib.Path('/etc/letsencrypt/live') / domain
        assert lineage == expected.resolve()
        root = ET.Element('BucketCnameConfiguration')
        cname = ET.SubElement(root, 'Cname')
        ET.SubElement(cname, 'Domain').text = domain
        certificate = ET.SubElement(cname, 'CertificateConfiguration')
        ET.SubElement(certificate, 'Certificate').text = (lineage / 'fullchain.pem').read_text()
        ET.SubElement(certificate, 'PrivateKey').text = (lineage / 'privkey.pem').read_text()
        ET.SubElement(certificate, 'Force').text = 'true'
        # A file argument keeps the private key out of process arguments/logs.
        with tempfile.TemporaryDirectory(prefix='pilot-oss-certificate-') as tmp:
            path = pathlib.Path(tmp) / 'certificate.xml'
            path.write_bytes(ET.tostring(root))
            path.chmod(0o600)
            api('ossutil', 'api', 'put-cname', '--bucket', bucket,
                '--cname-configuration', 'file://' + str(path), '--quiet')
        print('Renewed certificate deployed to OSS for ' + domain, flush=True)
    else:
        raise ValueError('Expected auth, cleanup or deploy')


if __name__ == '__main__':
    main()
