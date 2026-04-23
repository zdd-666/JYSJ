import requests
import json

r = requests.get(
    'http://localhost:8000/api/knowledge/search-by-task',
    params={
        'query': '线下沙龙策划方案',
        'task_type': 'plan',
        'activity_type': '线下沙龙',
        'debug': 'true'
    }
)
data = r.json()
print("=== Debug Info ===")
print(json.dumps(data.get('debug', {}), indent=2, ensure_ascii=False))
print("\n=== Scores ===")
for cat, chunks in data.get('grouped_results', {}).items():
    print(f"\n[{cat}]")
    for c in chunks:
        print(f"  {c['source']}: {c['relevance_score']}")
