/** Approximate centres, used until a village has its own coordinates. */
const districtCentres = {
  'ahmedabad|gujarat': [23.03, 72.58],
  'anand|gujarat': [22.56, 72.93],
  'bharuch|gujarat': [21.71, 72.99],
  'gandhinagar|gujarat': [23.22, 72.65],
  'kheda|gujarat': [22.75, 72.68],
  'mehsana|gujarat': [23.6, 72.38],
  'rajkot|gujarat': [22.3, 70.8],
  'surat|gujarat': [21.17, 72.83],
  'vadodara|gujarat': [22.31, 73.18],
};

export function mapPoints(villages) {
  const points = [];
  const grouped = new Map();
  for (const v of villages) {
    if (v.latitude != null && v.longitude != null)
      points.push({
        key: v.id,
        name: v.name,
        detail: `${v.district}, ${v.state}`,
        position: [v.latitude, v.longitude],
        count: 1,
      });
    else {
      const key = `${v.district}|${v.state}`.toLowerCase();
      if (districtCentres[key])
        grouped.set(key, [...(grouped.get(key) || []), v]);
    }
  }
  for (const [key, group] of grouped)
    points.push({
      key,
      name: `${group[0].district} district`,
      detail: `${group.map((v) => v.name).join(', ')}. Marker shows the district, not exact villages.`,
      position: districtCentres[key],
      count: group.length,
    });
  return points;
}
