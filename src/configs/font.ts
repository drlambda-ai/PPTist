import { t } from '@/i18n'

export interface FontOption {
  label: string
  value: string
  webFont?: boolean
}

export const FONTS: FontOption[] = [
  { label: t('默认字体'), value: '' },
  { label: '思源黑体', value: 'SourceHanSans' },
  { label: '思源宋体', value: 'SourceHanSerif' },
  { label: '文鼎PL楷体', value: 'WenDingPLKaiTi' },
  { label: '文鼎PL宋体', value: 'WenDingPLSongTi' },
  { label: '朱雀仿宋', value: 'ZhuQueFangSong' },
  { label: '霞鹜文楷', value: 'LXGWWenKai' },
  { label: '霞鹜新致宋', value: 'LXGWNeoZhiSong' },
  { label: '霞鹜新晰黑', value: 'LXGWNeoXiHei' },
  { label: '阿里巴巴普惠体', value: 'AlibabaPuHuiTi' },
  { label: '得意黑', value: 'DeYiHei' },
  { label: 'MiSans', value: 'MiSans' },
  { label: 'Yu Gothic', value: 'Yu Gothic' },
  { label: 'Noto Sans JP', value: 'Noto Sans JP', webFont: true },
  { label: 'Meiryo', value: 'Meiryo' },
  { label: 'Hiragino Sans', value: 'Hiragino Sans' },
  { label: 'Source Serif 4', value: 'SourceSerif4' },
  { label: 'JetBrains Mono', value: 'JetBrainsMono' },
  { label: 'Literata', value: 'Literata' },
  { label: 'Inter', value: 'Inter' },
  { label: 'Roboto', value: 'Roboto' },
  { label: 'Open Sans', value: 'OpenSans' },
  { label: 'Montserrat', value: 'Montserrat' },
  { label: 'Source Sans Pro', value: 'SourceSansPro' },
  { label: 'Merriweather', value: 'Merriweather' },
  { label: 'Lato', value: 'Lato' },
]

export interface FontPairing {
  id: string
  labelKey: string
  headingFont: string
  bodyFont: string
  headingLabel: string
  bodyLabel: string
  sample: string
}

export const FONT_PAIRINGS: FontPairing[] = [
  {
    id: 'modern-sans',
    labelKey: 'Modern Sans',
    headingFont: 'Inter',
    bodyFont: 'Inter',
    headingLabel: 'Inter',
    bodyLabel: 'Inter',
    sample: 'Aa',
  },
  {
    id: 'editorial-serif',
    labelKey: 'Editorial Serif',
    headingFont: 'Playfair Display',
    bodyFont: 'Inter',
    headingLabel: 'Playfair Display',
    bodyLabel: 'Inter',
    sample: 'Aa',
  },
  {
    id: 'executive-clean',
    labelKey: 'Executive Clean',
    headingFont: 'Plus Jakarta Sans',
    bodyFont: 'Inter',
    headingLabel: 'Plus Jakarta Sans',
    bodyLabel: 'Inter',
    sample: 'Aa',
  },
  {
    id: 'academic-classic',
    labelKey: 'Academic Classic',
    headingFont: 'Merriweather',
    bodyFont: 'SourceSansPro',
    headingLabel: 'Merriweather',
    bodyLabel: 'Source Sans',
    sample: 'Aa',
  },
  {
    id: 'technical-swiss',
    labelKey: 'Technical Swiss',
    headingFont: 'Space Grotesk',
    bodyFont: 'IBM Plex Sans',
    headingLabel: 'Space Grotesk',
    bodyLabel: 'IBM Plex Sans',
    sample: 'Aa',
  },
  {
    id: 'unified-cjk',
    labelKey: 'Unified CJK',
    headingFont: 'SourceHanSans',
    bodyFont: 'Noto Sans SC',
    headingLabel: 'Source Han Sans',
    bodyLabel: 'Noto Sans SC',
    sample: '永Aa',
  },
]