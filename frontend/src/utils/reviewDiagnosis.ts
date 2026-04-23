// 活动复盘 AI 初步诊断（规则版）
// 基于已计算的比率数据，给出轻量级判断和建议

interface DiagnosisResult {
  overall: string;
  findings: string[];
  suggestions: string[];
}

interface RatioData {
  key: string;
  label: string;
  pct: number | null;
}

// 判断比率等级
const getLevel = (pct: number | null): 'good' | 'normal' | 'low' | 'unknown' => {
  if (pct === null) return 'unknown'
  if (pct >= 70) return 'good'
  if (pct >= 40) return 'normal'
  return 'low'
}

// 计算有效比率数量
const countLevels = (ratios: RatioData[]) => {
  const counts = { good: 0, normal: 0, low: 0, unknown: 0 }
  ratios.forEach(r => { counts[getLevel(r.pct)]++ })
  return counts
}

// 获取整体表现描述
const getOverall = (counts: ReturnType<typeof countLevels>): string => {
  const { good, normal, low, unknown } = counts
  const total = good + normal + low
  if (total === 0) return '数据不足，建议补充更多指标'
  if (low > total / 2) return '多项指标偏低，需要重点复盘'
  if (good > total / 2) return '整体表现良好，多数指标达标'
  if (low >= 1 && good >= 1) return '部分达成预期，存在明显短板'
  return '基本达成预期，仍有优化空间'
}

// ==================== 线下沙龙诊断 ====================
const diagnoseSalon = (ratios: RatioData[]): DiagnosisResult => {
  const counts = countLevels(ratios)
  const findings: string[] = []
  const suggestions: string[] = []
  const hasData = ratios.some(r => r.pct !== null)

  if (!hasData) {
    return {
      overall: '数据不足，建议补充更多指标',
      findings: ['当前填写的实际数据较少，无法进行有效诊断'],
      suggestions: ['建议补充到场人数、留资人数、成交人数等核心数据', '填写用户反馈和执行观察，有助于更全面分析'],
    }
  }

  // 到场率分析
  const attendanceRate = ratios.find(r => r.key === 'attendance_rate')
  if (attendanceRate && getLevel(attendanceRate.pct) === 'low') {
    findings.push('到场率明显偏低，邀约到实际到场的转化较弱')
    suggestions.push('建议重点分析会前提醒机制、邀约精准度、活动吸引力和时间地点便利性')
  } else if (attendanceRate && getLevel(attendanceRate.pct) === 'good') {
    findings.push('到场率表现良好，邀约到实际到场转化较好')
  }

  // 留资率分析
  const leadRate = ratios.find(r => r.key === 'lead_rate')
  if (leadRate && getLevel(leadRate.pct) === 'low') {
    findings.push('留资率偏低，到场用户的信息收集效率不足')
    suggestions.push('建议优化现场留资引导，增加互动环节和信息收集触点')
  }

  // 转化率分析
  const convRate = ratios.find(r => r.key === 'conversion_rate')
  if (convRate && getLevel(convRate.pct) === 'low') {
    findings.push('转化偏弱，留资到成交的链路需要优化')
    suggestions.push('建议重点分析现场内容设计、客户匹配度和会后跟进动作')
  } else if (convRate && getLevel(convRate.pct) === 'good') {
    findings.push('转化表现不错，留资到成交的路径较顺畅')
  }

  // 补充建议
  if (counts.unknown > 0) {
    suggestions.push('部分关键数据未填写，补充后可获得更准确的诊断')
  }

  return {
    overall: getOverall(counts),
    findings: findings.slice(0, 3),
    suggestions: suggestions.slice(0, 3),
  }
}

// ==================== 线上直播诊断 ====================
const diagnoseLivestream = (ratios: RatioData[]): DiagnosisResult => {
  const counts = countLevels(ratios)
  const findings: string[] = []
  const suggestions: string[] = []
  const hasData = ratios.some(r => r.pct !== null)

  if (!hasData) {
    return {
      overall: '数据不足，建议补充更多指标',
      findings: ['当前填写的实际数据较少，无法进行有效诊断'],
      suggestions: ['建议补充预约人数、观看人数、互动人次、留资人数等核心数据'],
    }
  }

  // 预约→观看率
  const viewRate = ratios.find(r => r.key === 'reservation_show_rate')
  if (viewRate && getLevel(viewRate.pct) === 'low') {
    findings.push('预约到观看的转化偏低，开播吸引力不足')
    suggestions.push('建议分析开播提醒机制、直播预热和预约用户的触达渠道')
  } else if (viewRate && getLevel(viewRate.pct) === 'good') {
    findings.push('预约到观看转化良好，直播预热效果不错')
  }

  // 互动率
  const interactionRate = ratios.find(r => r.key === 'interaction_rate')
  if (interactionRate && getLevel(interactionRate.pct) === 'low') {
    findings.push('互动率偏低，观众参与度不足')
    suggestions.push('建议增加互动环节设计，如抽奖、问答、投票等提升参与感')
  }

  // 留资率
  const leadRate = ratios.find(r => r.key === 'lead_rate')
  if (leadRate && getLevel(leadRate.pct) === 'low') {
    findings.push('观看到留资转化效率偏低')
    suggestions.push('建议分析口播引导话术、福利钩子设计和留资承接链路')
  }

  // 成交率
  const purchaseRate = ratios.find(r => r.key === 'purchase_rate')
  if (purchaseRate && getLevel(purchaseRate.pct) === 'low') {
    findings.push('成交率偏低，观看用户的购买转化不足')
    suggestions.push('建议优化产品讲解节奏、优惠策略和购买引导路径')
  } else if (purchaseRate && getLevel(purchaseRate.pct) === 'good') {
    findings.push('成交转化表现不错')
  }

  if (counts.unknown > 0) {
    suggestions.push('部分关键数据未填写，补充后可获得更准确的诊断')
  }

  return {
    overall: getOverall(counts),
    findings: findings.slice(0, 3),
    suggestions: suggestions.slice(0, 3),
  }
}

// ==================== 招商会诊断 ====================
const diagnoseInvestment = (ratios: RatioData[]): DiagnosisResult => {
  const counts = countLevels(ratios)
  const findings: string[] = []
  const suggestions: string[] = []
  const hasData = ratios.some(r => r.pct !== null)

  if (!hasData) {
    return {
      overall: '数据不足，建议补充更多指标',
      findings: ['当前填写的实际数据较少，无法进行有效诊断'],
      suggestions: ['建议补充邀约线索数、到场人数、有效洽谈数、签约客户数等核心数据'],
    }
  }

  // 报名率
  const signupRate = ratios.find(r => r.key === 'signup_rate')
  if (signupRate && getLevel(signupRate.pct) === 'low') {
    findings.push('报名率偏低，邀约精准度或吸引力不足')
    suggestions.push('建议优化邀约话术和目标客户筛选，提升邀约精准度')
  }

  // 到场率
  const attendanceRate = ratios.find(r => r.key === 'attendance_rate')
  if (attendanceRate && getLevel(attendanceRate.pct) === 'low') {
    findings.push('到场率偏低，报名客户的实际出席意愿不强')
    suggestions.push('建议加强会前跟进，确认参会意向和出行安排')
  }

  // 洽谈率
  const negotiationRate = ratios.find(r => r.key === 'negotiation_rate')
  if (negotiationRate && getLevel(negotiationRate.pct) === 'low') {
    findings.push('有效洽谈率偏低，到场后沟通深度不够')
    suggestions.push('建议分析会场流程设计和客户分层引导，提升洽谈效率')
  }

  // 意向率
  const intentRate = ratios.find(r => r.key === 'intent_rate')
  if (intentRate && getLevel(intentRate.pct) === 'low') {
    findings.push('意向转化率偏低，洽谈到合作的推进不足')
    suggestions.push('建议优化招商政策吸引力、现场决策支持和销售跟进策略')
  }

  // 签约率
  const signingRate = ratios.find(r => r.key === 'signing_rate')
  if (signingRate && getLevel(signingRate.pct) === 'low') {
    findings.push('签约率偏低，意向到签约的最后一步转化较弱')
    suggestions.push('建议分析招商政策吸引力、销售承接能力和合同流程效率')
  } else if (signingRate && getLevel(signingRate.pct) === 'good') {
    findings.push('签约转化表现不错')
  }

  if (counts.unknown > 0) {
    suggestions.push('部分关键数据未填写，补充后可获得更准确的诊断')
  }

  return {
    overall: getOverall(counts),
    findings: findings.slice(0, 3),
    suggestions: suggestions.slice(0, 3),
  }
}

// ==================== 主入口 ====================
export const diagnoseReview = (
  typeKey: string,
  ratios: RatioData[]
): DiagnosisResult => {
  switch (typeKey) {
    case 'salon':
      return diagnoseSalon(ratios)
    case 'livestream':
      return diagnoseLivestream(ratios)
    case 'investment':
      return diagnoseInvestment(ratios)
    default:
      return {
        overall: '暂不支持该活动类型的智能诊断',
        findings: [],
        suggestions: ['建议填写更多数据以获得分析'],
      }
  }
}
