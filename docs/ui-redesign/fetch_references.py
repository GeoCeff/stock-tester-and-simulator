"""Download official reference images for private design study. Python 3 stdlib only."""
from pathlib import Path
from urllib.request import Request, urlopen
from concurrent.futures import ThreadPoolExecutor

ROOT = Path(__file__).resolve().parent / 'references' / 'official'
ASSETS = {
    '01-ibkr-mosaic.png': 'https://www.ibkrguides.com/traderworkstation/resources/images/mosaic.png',
    '02-ibkr-order-entry.png': 'https://www.ibkrguides.com/traderworkstation/resources/images/orderentry.png',
    '03-ibkr-activity.png': 'https://www.ibkrguides.com/traderworkstation/resources/images/orders.png',
    '04-tastytrade-charting.png': 'https://images.contentstack.io/v3/assets/blt7dc2e3d4a7071563/bltf75ab4e4eca25c00/68a77ce17051685d0204acbe/05_DESKTOP-Charting_720x600_v03.png?auto=webp&disable=upscale&format=png&quality=80',
    '05-tastytrade-desktop.png': 'https://images.contentstack.io/v3/assets/blt7dc2e3d4a7071563/blt17bf89b517043fec/67db129d5baf486fcf3b0a09/05_DESKTOP-PLATFORM_HERO_800x800_v01a_r1_2X.png?auto=webp&disable=upscale&format=png&quality=80',
    '06-ibkr-client-portal.jpg': 'https://portal.interactivebrokers.com/images/web/client-portal-desktop-q2-25.jpg?v2=',
    '07-ibkr-portal-ticket.png': 'https://portal.interactivebrokers.com/images/web/client-portal-laptop-q2-25.png',
}

def get(pair):
    name, url = pair
    try:
        with urlopen(Request(url, headers={'User-Agent':'Mozilla/5.0','Accept':'image/png,image/jpeg,image/webp,image/*'}), timeout=20) as r:
            data = r.read(25 * 1024 * 1024 + 1)
        if len(data) > 25 * 1024 * 1024: raise ValueError('image exceeds size limit')
        if data.startswith(b'\x89PNG\r\n\x1a\n'): ext = '.png'
        elif data.startswith(b'\xff\xd8\xff'): ext = '.jpg'
        elif data[:4] == b'RIFF' and data[8:12] == b'WEBP': ext = '.webp'
        else: raise ValueError('not a recognized image; open the official page manually')
        path = (ROOT / name).with_suffix(ext)
        path.write_bytes(data)
        return f'OK {path.name}', True
    except Exception as exc:
        return f'FAILED {name}: {exc}', False

if __name__ == '__main__':
    ROOT.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(get, ASSETS.items()))
    for msg, _ in results: print(msg)
    print(f'{sum(ok for _,ok in results)}/{len(results)} downloaded. See references/README.md for manual alternatives.')
    raise SystemExit(0 if all(ok for _,ok in results) else 1)
