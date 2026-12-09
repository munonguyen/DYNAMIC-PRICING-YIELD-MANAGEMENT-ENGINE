#!/usr/bin/env python3
"""Build native Draw.io models. PNG/SVG exports use the installed Draw.io renderer."""
from pathlib import Path
from urllib.parse import quote
import xml.etree.ElementTree as ET
OUT = Path(__file__).resolve().parent
INK='#232F3E'; GRAY='#667085'; GREEN='#16835D'; PURPLE='#8C4FFF'; ORANGE='#ED7100'; PINK='#E7157B'; BLUE='#147EBA'; STEP_BLUE='#2563EB'

def svg_uri(svg: str) -> str:
 # Draw.io splits style attributes on ';', so use comma + percent-encoded SVG (zero semicolons!)
 compact = ' '.join(svg.strip().split())
 return 'data:image/svg+xml,' + quote(compact, safe=':/(),-._')

def icon_uri(filename: str) -> str:
 return svg_uri((OUT / 'icons' / filename).read_text(encoding='utf-8'))

GITHUB_ICON = icon_uri('github.svg')
JENKINS_ICON = icon_uri('jenkins.svg')
DOCKER_ICON = icon_uri('docker.svg')

AWS_CLOUD_BADGE = svg_uri('''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">
<rect width="40" height="40" fill="#16835D"/>
<path d="M12.5 27h15.5a5.5 5.5 0 0 0 .8-10.94A7.5 7.5 0 0 0 14.3 14.5 6 6 0 0 0 12.5 27Z" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linejoin="round"/>
</svg>''')

class Page:
 def __init__(self,id,title,subtitle,width=1450,height=980):
  self.diagram=ET.Element('diagram',id=id,name=title)
  self.model=ET.SubElement(self.diagram,'mxGraphModel',dx=str(width),dy=str(height),grid='0',gridSize='10',page='1',pageScale='1',pageWidth=str(width),pageHeight=str(height),background='#FFFFFF',math='0',shadow='0')
  self.root=ET.SubElement(self.model,'root');ET.SubElement(self.root,'mxCell',id='0');ET.SubElement(self.root,'mxCell',id='1',parent='0');self.n=1
  self.text(title,40,28,width-80,45,28,bold=True)
  self.text(subtitle,40,82,width-80,35,16,color=GRAY)
 def cell(self,label,x,y,w,h,style):
  self.n+=1;id=str(self.n);v=ET.SubElement(self.root,'mxCell',id=id,parent='1',vertex='1',value=label,style=style)
  ET.SubElement(v,'mxGeometry',x=str(x),y=str(y),width=str(w),height=str(h),attrib={'as':'geometry'});return id
 def text(self,label,x,y,w,h,size=17,bold=False,color=INK,align='left'):
  return self.cell(label,x,y,w,h,f'text;html=0;fillColor=none;strokeColor=none;fontFamily=Arial;fontSize={size};fontColor={color};align={align};verticalAlign=middle;whiteSpace=wrap;fontStyle={1 if bold else 0};')
 def group(self,label,x,y,w,h,color=GRAY,fill='none',dash=True,rounded=False,stroke_w=1.5):
  style=f'fillColor={fill};strokeColor={color};strokeWidth={stroke_w};dashed={1 if dash else 0};dashPattern=4 4;rounded={1 if rounded else 0};arcSize=10;'
  id=self.cell('',x,y,w,h,style)
  if label: self.text(label,x+14,y+8,w-28,28,15,True,color)
  return id
 def box(self,label,x,y,w,h,color=GREEN,fill='#FFFFFF',dash=False,size=17,rounded=False,bold=False):
  return self.cell(label,x,y,w,h,f'rounded={1 if rounded else 0};arcSize=10;fillColor={fill};strokeColor={color};strokeWidth=1.5;fontFamily=Arial;fontSize={size};fontColor={INK};align=center;verticalAlign=middle;whiteSpace=wrap;spacing=10;html=0;dashed={1 if dash else 0};fontStyle={1 if bold else 0};')
 def icon(self,label,name,x,y,color=PURPLE,w=68,resource=True,label_w=None,label_h=60,font_size=16):
  shape=f'shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.{name};' if resource else f'shape=mxgraph.aws4.{name};'
  id=self.cell('',x,y,w,w,shape+f'fillColor={color};strokeColor={"#FFFFFF" if resource else "none"};gradientColor=none;aspect=fixed;sketch=0;outlineConnect=0;')
  if label:
   lw=label_w if label_w is not None else w+132
   self.text(label,x+(w-lw)//2,y+w+6,lw,label_h,font_size,False,align='center')
  return id
 def svg_icon(self,uri,x,y,w,h,label='',label_w=240,label_h=46,font_size=15):
  id=self.cell('',x,y,w,h,f'shape=image;verticalLabelPosition=bottom;verticalAlign=top;imageAspect=1;aspect=fixed;image={uri};')
  if label:
   self.text(label,x+(w-label_w)//2,y+h+6,label_w,label_h,font_size,False,align='center')
  return id
 def db(self,label,x,y,w=130,h=72,dash=False,font_size=16):
  id=self.cell('',x,y,w,h,f'shape=cylinder3;boundedLbl=1;backgroundOutline=1;size=15;fillColor=#FFFFFF;strokeColor={BLUE};strokeWidth=2;dashed={1 if dash else 0};')
  self.text(label,x-25,y+h+8,w+50,48,font_size,False,align='center');return id
 def edge(self,points,label='',color=INK,dash=False,stroke_w=1.8,start_arrow=False):
  self.n+=1
  sa='startArrow=block;startFill=1;' if start_arrow else ''
  e=ET.SubElement(self.root,'mxCell',id=str(self.n),parent='1',edge='1',value=label,style=f'edgeStyle=none;rounded=0;html=0;{sa}endArrow=block;endFill=1;strokeWidth={stroke_w};strokeColor={color};dashed={1 if dash else 0};fontFamily=Arial;fontSize=14;fontColor={color};labelBackgroundColor=#FFFFFF;')
  g=ET.SubElement(e,'mxGeometry',relative='1',attrib={'as':'geometry'})
  ET.SubElement(g,'mxPoint',x=str(points[0][0]),y=str(points[0][1]),attrib={'as':'sourcePoint'})
  ET.SubElement(g,'mxPoint',x=str(points[-1][0]),y=str(points[-1][1]),attrib={'as':'targetPoint'})
  if len(points)>2:
   a=ET.SubElement(g,'Array',attrib={'as':'points'})
   for x,y in points[1:-1]:ET.SubElement(a,'mxPoint',x=str(x),y=str(y))
  return str(self.n)
 def step(self,num,x,y,color=INK,size=32,font_size=15):
  return self.cell(str(num),x,y,size,size,f'ellipse;fillColor=#FFFFFF;strokeColor={color};strokeWidth=2;fontColor={color};fontFamily=Arial;fontSize={font_size};fontStyle=1;align=center;verticalAlign=middle;')
 def note(self,label,x,y,w,h):return self.box(label,x,y,w,h,color='#C8CDD2',fill='#F8FAFC',size=15)

system=Page('system','ArenaPulse | SYSTEM ARCHITECTURE','Logical application view • Java 17 / Spring Boot 3.3 • source and documented deployment • 04 Dec 2026')
system.group('CLIENT APPLICATIONS',40,150,230,490)
system.group('SPRING BOOT BACKEND · N-TIER',330,150,580,490,GREEN)
system.group('DATA & STORAGE',970,150,420,490,BLUE)
system.icon('React Web\nCustomer + role portals','client',120,225,BLUE,resource=False)
system.icon('Expo / React Native\nMobile application','mobile_client',120,440,BLUE,resource=False)
system.box('REST controllers\nSession authentication · validation',500,195,350,75,GREEN)
system.group('APPLICATION SERVICES',355,310,530,190,GREEN)
for title,x,y in [('Discovery & venues',370,355),('Pricing & booking',540,355),('Payments & ledger',710,355),('Accounts & RBAC',370,425),('Check-in & operations',540,425),('Community & reviews',710,425)]:
 system.box(title,x,y,155,48,GREEN,size=15)
system.box('Repositories · JPA / JDBC\nTransactions · Flyway schema',500,540,350,70,BLUE)
system.db('PostgreSQL 16\nBusiness source of truth',1020,220)
system.db('Redis 7\nSessions · replay protection',1220,220)
system.box('Media filesystem\nCourt photos · KYC',1000,455,170,75,BLUE,size=16)
system.db('MongoDB adapter\nOptional by configuration',1220,455,dash=True)
system.edge([(188,258),(300,258),(300,232),(500,232)],'HTTPS / JSON');system.step(1,305,175)
system.edge([(188,474),(300,474),(300,245),(500,245)])
system.edge([(675,270),(675,310)]);system.step(2,688,277)
system.edge([(675,500),(675,540)]);system.step(3,688,506)
system.edge([(850,575),(940,575),(940,200),(1085,200),(1085,220)],'SQL');system.step(4,920,545)
system.edge([(885,380),(955,380),(1285,380),(1285,338)],'Session / cache')
system.edge([(885,465),(950,465),(950,495),(1000,495)],'Files')
system.group('INTEGRATIONS · EXTERNAL SYSTEMS',330,705,1060,155)
system.box('payOS\nCheckout API + signed webhook',365,755,275,68,PINK,size=17)
system.box('Google OAuth\nExternal sign-in',680,755,265,68,BLUE,size=17)
system.box('SMTP / SMS delivery\nProvider configuration required',985,755,365,68,GRAY,dash=True,size=17)
system.edge([(470,500),(470,675),(502,675),(502,755)],'Payment API / callback')
system.edge([(820,270),(930,270),(930,675),(810,675),(810,755)],'OAuth / delivery')
system.note('LOCAL vNEXT: “Near me” → opt-in position → PostgreSQL bounding box + Haversine → sorted rental list → Google Maps directions.\nNearby source is tested locally; production activation and real venue-coordinate verification are separate.',40,900,1350,66)

aws=Page('aws-deployment','ArenaPulse | CI/CD & AWS DEPLOYMENT ARCHITECTURE','Development & CI/CD pipeline (GitHub + Jenkins Docker) → Operation module (AWS ap-southeast-1) • 09 Dec 2026',width=1560,height=1130)

# ================= LEFT COLUMN: Development & CI/CD Module =================
aws.icon('','user',172,118,BLUE,w=56,resource=False)
aws.text('Developer / DevOps',236,131,175,30,15,bold=True,color=INK)

aws.group('',44,238,312,732,color=ORANGE,fill='#FFFDF9',dash=False,rounded=True,stroke_w=2)

# Step 1: Push code -> GitHub
aws.edge([(200,178),(200,268)],color=GRAY,stroke_w=2)
aws.step('1',152,193,color=GRAY,size=32)
aws.text('Push code\n(main)',212,188,125,40,14,bold=True,color=INK)

aws.svg_icon(GITHUB_ICON,168,268,64,64,'GitHub Repository\nmain · Jenkinsfile',label_w=240,label_h=44,font_size=15)

# Step 2: Poll SCM -> Jenkins
aws.edge([(200,382),(200,450)],color=GRAY,stroke_w=2)
aws.step('2',152,398,color=GRAY,size=32)
aws.text('Poll SCM (H/5)\nSSH Deploy Key',212,394,132,42,13.5,bold=True,color=INK)

aws.svg_icon(JENKINS_ICON,160,442,80,80,'Jenkins LTS (Docker)\nJDK 21 · Maven 3.9 · Node 22',label_w=260,label_h=44,font_size=14.5)

# Step 3: Build & Package -> Docker / Artifacts
aws.edge([(200,568),(200,624)],color=GRAY,stroke_w=2)
aws.step('3',152,579,color=GRAY,size=32)
aws.text('Build & Package',212,582,132,26,14,bold=True,color=INK)

aws.box('',72,624,256,134,color='#94A3B8',fill='#FFFFFF',rounded=True)
aws.svg_icon(DOCKER_ICON,165,628,70,70,'Spring Boot JAR + Vite dist\nAWS CLI v2 · SSH/SCP',label_w=240,label_h=44,font_size=13.5)

# Arrow -> Manual Release Gate
aws.edge([(200,758),(200,796)],color=PINK,stroke_w=2)
aws.box('Manual Release Gate\nApprove Deploy (10m timeout)\nSKIP · DRY_RUN_CHECK\nFRONTEND_S3 · BACKEND_EC2',72,796,256,144,color=PINK,fill='#FFF5F8',rounded=True,size=14)

aws.text('Development & CI/CD module',44,980,312,30,17,bold=True,color=INK,align='center')

# ================= RIGHT COLUMN: Operation Module (AWS Cloud) =================
aws.icon('','users',920,116,BLUE,w=60,resource=False)
aws.text('End users\narenapulse.online',990,124,185,42,15,bold=True,color=INK)

# Green AWS Cloud boundary
aws.group('',455,238,1065,732,color=GREEN,fill='#FFFFFF',dash=False,rounded=False,stroke_w=2)
aws.svg_icon(AWS_CLOUD_BADGE,455,238,40,40)
aws.text('AWS Cloud · ap-southeast-1 (Singapore)',504,244,410,28,16,bold=True,color=GREEN)

# Step 5: End users <-> CloudFront
aws.edge([(950,180),(950,268)],color=INK,stroke_w=2,start_arrow=True)
aws.step('5',966,194,color=STEP_BLUE,size=32)
aws.text('HTTPS',875,200,66,24,14,bold=True,color=STEP_BLUE,align='right')

# CloudFront + ACM
aws.icon('Amazon CloudFront\nHTTPS Edge Distribution','cloudfront',916,268,PURPLE,w=68,label_w=220,label_h=44,font_size=15)
aws.icon('ACM TLS\nus-east-1','certificate_manager',1125,274,GREEN,w=56,label_w=140,label_h=38,font_size=14)
aws.edge([(1125,302),(984,302)],'TLS',color=GREEN,dash=True,stroke_w=1.6)

# Upper-Left Zone: Static Web Delivery (mint tint)
aws.group('STATIC WEB DELIVERY · S3 + IAM',485,405,425,210,color=GREEN,fill='#EEF8F2',dash=True,stroke_w=1.5)
aws.icon('AWS IAM\nScoped Deploy User\n(S3 + CF only)','identity_and_access_management',535,455,PINK,w=58,label_w=165,label_h=58,font_size=13.5)
aws.icon('Amazon S3\nWeb build · OAC\nImmutable assets','s3',775,452,GREEN,w=64,label_w=185,label_h=58,font_size=13.5)
aws.edge([(593,484),(775,484)],'S3 sync +\nCF invalidation',color=GREEN,stroke_w=1.8)

# Upper-Right Zone: External Providers (slate tint)
aws.group('EXTERNAL INTEGRATIONS',995,405,495,210,color=GRAY,fill='#F8FAFC',dash=True,stroke_w=1.5)
aws.box('payOS Gateway\nCheckout API + Webhook',1020,462,210,74,color=PINK,fill='#FFFFFF',rounded=True,size=14)
aws.box('Google OAuth 2.0\nExternal Sign-In',1255,462,210,74,color=BLUE,fill='#FFFFFF',rounded=True,size=14)
aws.text('SMTP / SMS OTP adapters optional by environment config',1020,554,445,32,13,color=GRAY,align='center')

# Lower Zone: EC2 Application Origin (ice-blue tint + orange dashed border)
aws.group('AMAZON EC2 ORIGIN · SINGAPORE',485,648,1005,300,color=ORANGE,fill='#EFF6FC',dash=True,stroke_w=1.8)
aws.icon('Amazon EC2\nApplication Host','ec2',518,700,ORANGE,w=62,label_w=140,label_h=42,font_size=14)
aws.box('nginx\nAPI + Socket.IO proxy',650,702,190,64,color=ORANGE,fill='#FFFFFF',rounded=True,size=15)
aws.box('Spring Boot JAR (systemd)\narenapulse-backend (:8085)\nNode.js Socket.IO (:18125)',915,696,270,76,color=GREEN,fill='#FFFFFF',rounded=True,size=14)
aws.db('PostgreSQL 16\nBusiness DB · Flyway',835,828,w=120,h=52,font_size=14)
aws.db('Redis 7\nSessions · Cache · RL',1150,828,w=120,h=52,font_size=14)

# Runtime edges inside AWS (clean 85px vertical corridor at x=950!)
aws.edge([(916,312),(807,312),(807,452)],'5a · Web assets',color=PURPLE,stroke_w=1.8)
aws.edge([(950,384),(950,628),(745,628),(745,702)],'5b · /api/* & /socket.io/*',color=STEP_BLUE,stroke_w=1.8)
aws.edge([(840,734),(915,734)],color=INK,stroke_w=1.8)
aws.edge([(1015,772),(1015,800),(895,800),(895,828)],'SQL',color=BLUE,stroke_w=1.8)
aws.edge([(1085,772),(1085,800),(1210,800),(1210,828)],'Cache / RL',color=BLUE,stroke_w=1.8)
aws.edge([(1125,615),(1125,696)],'API / Callback',color=GRAY,dash=True,stroke_w=1.6)

# ================= CROSS-MODULE DEPLOY ARROWS (ZERO CROSSINGS!) =================
# 4a: Manual Gate -> AWS IAM (Web Deploy)
aws.edge([(328,840),(396,840),(396,484),(535,484)],color=GREEN,stroke_w=2.2)
aws.step('4a',379,560,color=GREEN,size=34,font_size=14)
aws.cell('Web Deploy\n(AWS CLI)',356,600,82,34,f'text;html=0;fillColor=#FFFFFF;strokeColor=none;fontFamily=Arial;fontSize=12;fontColor={GREEN};align=center;verticalAlign=middle;whiteSpace=wrap;fontStyle=1;')

# 4b: Manual Gate -> EC2 (Backend Deploy)
aws.edge([(328,900),(426,900),(426,731),(518,731)],color=ORANGE,stroke_w=2.2)
aws.step('4b',409,778,color=ORANGE,size=34,font_size=14)
aws.cell('SSH / SCP\nJAR + restart',378,818,96,34,f'text;html=0;fillColor=#FFFFFF;strokeColor=none;fontFamily=Arial;fontSize=12;fontColor={ORANGE};align=center;verticalAlign=middle;whiteSpace=wrap;fontStyle=1;')

aws.text('Operation module (AWS ap-southeast-1)',455,980,1065,30,17,bold=True,color=INK,align='center')

aws.note('Runtime: CloudFront + S3 (Web, OAC) and EC2 + nginx (API/Socket.IO, systemd arenapulse-backend). PostgreSQL 16 and Redis 7 are existing application stores (not RDS/ElastiCache).\nCI/CD: Jenkins LTS (Docker) polls GitHub main (H/5), builds Spring Boot JAR + Vite dist, and requires Manual Release Gate approval before S3/CloudFront (4a) or EC2 (4b) deployment.',44,1028,1476,72)

org=Page('aws-organization','ArenaPulse | AWS ORGANIZATION · PROPOSED','Design only • management + developer + tester + production accounts • not provisioned by this documentation change')
org.group('AWS ORGANIZATION · TARGET ACCOUNT BOUNDARIES',210,145,1180,625)
org.icon('Organization owner','user',70,375,GRAY,resource=False,w=60)
org.group('MANAGEMENT ACCOUNT',240,190,265,530,PINK)
org.icon('AWS Organizations','organizations',335,265,PINK,w=72)
org.icon('AWS Budgets\nAlerts / configured actions','budgets_2',335,435,GREEN,w=64)
org.text('SCP guardrails\nRestrict destructive actions\nNo workloads in management',263,590,220,90,17,align='center')
org.group('NON-PRODUCTION OU',535,190,545,530,GREEN)
org.group('DEVELOPER ACCOUNT',555,260,245,425,GREEN)
org.group('TESTER ACCOUNT',815,260,245,425,BLUE)
org.icon('Local development\nDocker · disposable database','client',640,325,BLUE,resource=False,w=60)
org.icon('Amazon S3 artifacts','s3',640,475,GREEN,w=60)
org.text('Versioning + Object Lock\nGovernance retention\nStorage / requests remain billable',570,592,215,75,15,align='center')
org.icon('Acceptance tests\nSeeded data only','client',905,325,BLUE,resource=False,w=60)
org.box('Tester sign-off\nNo production credentials\nNo real money movement',835,510,205,100,BLUE,size=16)
org.group('PRODUCTION OU',1110,190,255,530,ORANGE)
org.icon('Existing production\nS3 / CloudFront / EC2','ec2',1200,325,ORANGE,w=64)
org.box('Manual release gate\nArtifact + checksum\nVerified rollback',1130,510,215,100,ORANGE,size=16)
org.edge([(130,405),(210,405),(210,301),(335,301)],'1')
org.edge([(407,301),(520,301),(520,230),(1095,230),(1095,260)],'2 · policies / account structure')
org.edge([(800,465),(815,465)],'3')
org.edge([(1060,560),(1130,560)],'4 · approval')
org.note('COST BOUNDARY: AWS Organizations has no separate service charge; member resources can incur charges. A budget is not a hard billing cap.\nLocal runtime is the developer baseline. S3 Object Lock protects retained object versions; retention does not prevent storage cost.',40,825,1350,86)

mx=ET.Element('mxfile',host='Draw.io Integration',modified='2026-12-04T00:00:00.000Z',agent='ArenaPulse architecture documentation',version='26.0.0',type='device')
for p in [system,aws,org]:mx.append(p.diagram)
ET.indent(mx);ET.ElementTree(mx).write(OUT/'ArenaPulse-Architecture.drawio',encoding='utf-8',xml_declaration=True)
for key,p in [('system-architecture',system),('aws-deployment',aws),('aws-organization',org)]:
 p.model.tail=None
 ET.ElementTree(p.model).write(OUT/(key+'.xml'),encoding='utf-8',xml_declaration=True)
print('Built native Draw.io source: system, AWS deployment and proposed Organization')
