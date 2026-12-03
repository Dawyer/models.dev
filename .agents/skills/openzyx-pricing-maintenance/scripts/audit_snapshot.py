#!/usr/bin/env python3
"""Read-only structural audit; does not certify official prices or stage acceptance."""
import argparse
from collections import Counter
from datetime import date, datetime, timezone
import hashlib
import json
import math
from pathlib import Path
import sys


def audit(path):
    raw = Path(path).read_bytes()
    data = json.loads(raw)
    errors = []
    if not isinstance(data, dict):
        raise ValueError('Root must be an object')
    models = data.get('models')
    if not isinstance(models, list) or not models:
        raise ValueError('models must be a nonempty array')
    try:
        updated = date.fromisoformat(data.get('updatedAt', ''))
        if updated > datetime.now(timezone.utc).date():
            errors.append('updatedAt is in the future')
    except (ValueError, TypeError):
        errors.append('updatedAt must be an ISO date')
    identities = Counter()
    providers = set()
    zero_quotes = []
    subscriptions = []
    unknown = Counter()
    for i, model in enumerate(models):
        if not isinstance(model, dict):
            errors.append(f'models[{i}] must be an object')
            continue
        for key in ('id', 'name', 'pid', 'provider'):
            if not isinstance(model.get(key), str) or not model[key].strip():
                errors.append(f'models[{i}].{key} must be a nonempty string')
        identity = f"{model.get('pid')}/{model.get('id')}"
        identities[identity] += 1
        if isinstance(model.get('provider'), str):
            providers.add(model['provider'])
        for field in ('input', 'output', 'cache'):
            value = model.get(field)
            if value is None:
                unknown[field] += 1
            elif (isinstance(value, bool) or not isinstance(value, (int, float))
                  or not math.isfinite(value) or value < 0):
                errors.append(f'models[{i}].{field} must be a finite nonnegative number or null')
        if model.get('input') == 0 and model.get('output') == 0:
            zero_quotes.append(identity)
        if model.get('channel') == 'sub':
            subscriptions.append(identity)
    review = {
        'repeated_provider_model_ids_need_condition_check': {
            k: v for k, v in identities.items() if v > 1},
        'zero_quotes_need_free_or_subscription_evidence': zero_quotes,
        'subscription_quotes_need_separate_billing_semantics': subscriptions,
        'unknown_price_counts': dict(unknown),
        'sources_require_manual_dependency_and_provenance_check': data.get('sources'),
    }
    if data.get('providerCount') != len(providers):
        review['providerCount_mismatch'] = {
            'declared': data.get('providerCount'), 'observed': len(providers)}
    return {
        'scope': 'snapshot-structure-only; not official-price or stage certification',
        'file': str(Path(path).resolve()),
        'sha256': hashlib.sha256(raw).hexdigest(),
        'checkedAt': datetime.now(timezone.utc).isoformat(),
        'updatedAt': data.get('updatedAt'),
        'modelCount': len(models),
        'observedProviderCount': len(providers),
        'structureStatus': 'FAIL' if errors else 'PASS',
        'errors': errors,
        'manualReview': review,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('snapshot', help='Path to pricing.json (read only)')
    args = parser.parse_args()
    try:
        result = audit(args.snapshot)
    except (OSError, ValueError, TypeError, OverflowError, RecursionError) as exc:
        result = {'scope': 'snapshot-structure-only', 'structureStatus': 'FAIL',
                  'errors': [str(exc)]}
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0 if result['structureStatus'] == 'PASS' else 1


if __name__ == '__main__':
    sys.exit(main())
