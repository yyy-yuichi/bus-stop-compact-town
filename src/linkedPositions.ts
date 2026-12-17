// National row → separately registered public position. Based on the route/stop
// IDs in the Nov 2026 direction review. Never match another operator at the
// same coordinate, and never transfer a computed walk to the national point.
export const linkedPositions: Record<string, [string, ...string[]]> = {
  'mlit-p11-22-35:321': ['131.41246_34.39238', 'jr-chugoku:60088 1'],
  'mlit-p11-22-35:549': ['131.40992_34.33489', 'jr-chugoku:60080 2'],
  'mlit-p11-22-35:558': ['131.40793_34.3311', 'jr-chugoku:60079 2'],
  'mlit-p11-22-35:586': ['131.94069_34.31916', 'iwakuni:310_02'],
  'mlit-p11-22-35:735': ['131.47377_34.27215', 'jr-chugoku:60067 1'],
  'mlit-p11-22-35:1082': ['131.30709_34.21327', 'jr-chugoku:60104 1'],
  'mlit-p11-22-35:1089': ['131.51702_34.21256', 'jr-chugoku:60059 2'],
  'mlit-p11-22-35:1091': ['131.37451_34.21238', 'jr-chugoku:60115 1'],
  'mlit-p11-22-35:1292': ['132.17629_34.18521', 'iwakuni:683_01'],
  'mlit-p11-22-35:1337': ['132.18058_34.17973', 'iwakuni:682_02'],
  'mlit-p11-22-35:1382': ['132.16248_34.17556', 'iwakuni:i-453_02'],
  'mlit-p11-22-35:1505': ['131.43358_34.16753', 'jr-chugoku:60096 2'],
  'mlit-p11-22-35:2198': ['131.39361_34.10097', 'busit:10002600'],
  'mlit-p11-22-35:2342': ['132.20871_34.08751', 'iwakuni:i-592_02'],
  'mlit-p11-22-35:2421': ['132.20861_34.07901', 'iwakuni:i-581_02'],
  'mlit-p11-22-35:2489': ['132.20824_34.07319', 'iwakuni:i-555_02'],
  'mlit-p11-22-35:2912': ['131.01501_34.04441', 'taka-3800518284', 'taka-3800518285'],
  'mlit-p11-22-35:4076': ['132.25138_33.95256', 'bocho:00450669-000000001486'],
  'mlit-p11-22-35:4414': ['132.1172_33.8346', 'bocho:00450536-000000001209', 'bocho:00450536-000000001208'],
  'mlit-p11-22-35:4415': ['132.1061_33.83418', 'bocho:00450541-000000001218'],
};
