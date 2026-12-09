#!/usr/bin/env python3
"""Build native Draw.io models. PNG/SVG exports use the installed Draw.io renderer."""
from pathlib import Path
import xml.etree.ElementTree as ET
OUT = Path(__file__).resolve().parent
INK='#232F3E'; GRAY='#667085'; GREEN='#16835D'; PURPLE='#8C4FFF'; ORANGE='#ED7100'; PINK='#E7157B'; BLUE='#147EBA'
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
 def group(self,label,x,y,w,h,color=GRAY):
  id=self.cell('',x,y,w,h,f'fillColor=none;strokeColor={color};strokeWidth=1.5;dashed=1;dashPattern=4 4;rounded=0;')
  self.text(label,x+14,y+8,w-28,28,16,True,color);return id
 def box(self,label,x,y,w,h,color=GREEN,fill='#FFFFFF',dash=False,size=17):
  return self.cell(label,x,y,w,h,f'rounded=0;fillColor={fill};strokeColor={color};strokeWidth=1.5;fontFamily=Arial;fontSize={size};fontColor={INK};align=center;verticalAlign=middle;whiteSpace=wrap;spacing=10;html=0;dashed={1 if dash else 0};')
 def icon(self,label,name,x,y,color=PURPLE,w=68,resource=True):
  shape=f'shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.{name};' if resource else f'shape=mxgraph.aws4.{name};'
  id=self.cell('',x,y,w,w,shape+f'fillColor={color};strokeColor={"#FFFFFF" if resource else "none"};gradientColor=none;aspect=fixed;sketch=0;outlineConnect=0;')
  self.text(label,x-66,y+w+8,w+132,60,17,False,align='center');return id
 def db(self,label,x,y,w=130,h=72,dash=False):
  id=self.cell('',x,y,w,h,f'shape=cylinder3;boundedLbl=1;backgroundOutline=1;size=15;fillColor=#FFFFFF;strokeColor={BLUE};strokeWidth=2;dashed={1 if dash else 0};')
  self.text(label,x-20,y+h+9,w+40,48,17,False,align='center');return id
 def edge(self,points,label='',color=INK,dash=False):
  self.n+=1;e=ET.SubElement(self.root,'mxCell',id=str(self.n),parent='1',edge='1',value=label,style=f'edgeStyle=none;rounded=0;html=0;endArrow=block;endFill=1;strokeWidth=1.5;strokeColor={color};dashed={1 if dash else 0};fontFamily=Arial;fontSize=15;fontColor={color};labelBackgroundColor=#FFFFFF;')
  g=ET.SubElement(e,'mxGeometry',relative='1',attrib={'as':'geometry'})
  ET.SubElement(g,'mxPoint',x=str(points[0][0]),y=str(points[0][1]),attrib={'as':'sourcePoint'})
  ET.SubElement(g,'mxPoint',x=str(points[-1][0]),y=str(points[-1][1]),attrib={'as':'targetPoint'})
  if len(points)>2:
   a=ET.SubElement(g,'Array',attrib={'as':'points'})
   for x,y in points[1:-1]:ET.SubElement(a,'mxPoint',x=str(x),y=str(y))
  return str(self.n)
 def step(self,num,x,y):return self.cell(str(num),x,y,28,28,f'ellipse;fillColor=#FFFFFF;strokeColor={INK};fontColor={INK};fontFamily=Arial;fontSize=16;align=center;verticalAlign=middle;')
 def note(self,label,x,y,w,h):return self.box(label,x,y,w,h,color='#C8CDD2',fill='#F8FAFC',size=16)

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

aws=Page('aws-deployment','ArenaPulse | AWS DEPLOYMENT & CI/CD ARCHITECTURE','Runtime topology (ap-southeast-1) + Jenkins CI/CD pipeline with manual release gate • 09 Dec 2026',width=1520,height=1160)
# Top band: CI/CD Pipeline
aws.group('CI/CD DELIVERY PIPELINE · GITHUB + JENKINS (DOCKER)',40,130,1440,205,BLUE)
aws.box('GitHub Repository\nmain branch · Jenkinsfile\nSSH Deploy Key',68,185,222,96,INK,size=16)
aws.box('Jenkins LTS (Docker · JDK 21)\nPoll SCM (H/5) · Maven 3.9 · Node 22\nBuild JAR + Vite dist · AWS CLI v2',445,178,300,110,BLUE,size=16)
aws.box('Manual Release Gate\nApprove Deploy (10m timeout)\nSKIP · DRY_RUN · S3 · EC2',890,185,245,96,PINK,size=16)
aws.icon('AWS IAM · Scoped User\nS3 + CloudFront only','identity_and_access_management',1305,174,PINK,w=64)
aws.edge([(290,233),(445,233)],'CI-1 · SSH / Poll',color=BLUE)
aws.edge([(745,233),(890,233)],'CI-2 · Artifacts',color=BLUE)
aws.edge([(1135,208),(1305,208)],'CI-3 · Scoped key',color=PINK,dash=True)

# Lower band: AWS Production Runtime
aws.group('AWS PRODUCTION RUNTIME · AP-SOUTHEAST-1',290,400,1190,610,PURPLE)
aws.icon('Users & applications\narenapulse.online','users',85,650,GRAY,resource=False,w=70)
aws.icon('AWS Certificate Manager\nTLS · us-east-1','certificate_manager',398,455,GREEN,w=64)
aws.icon('Amazon CloudFront\nHTTPS edge distribution','cloudfront',392,650,PURPLE,w=76)
aws.icon('Amazon S3\nWeb build · OAC','s3',790,455,GREEN,w=76)
aws.box('External providers\npayOS · Google OAuth',1155,460,275,86,GRAY,size=17)
aws.group('AMAZON EC2 ORIGIN · SINGAPORE',675,655,765,325,ORANGE)
aws.icon('Amazon EC2\nApplication host','ec2',695,708,ORANGE,w=62)
aws.box('nginx\nAPI + Socket.IO routing',860,708,200,68,ORANGE,size=17)
aws.box('Spring Boot JAR (systemd)\nNode.js / Socket.IO',1130,708,275,68,GREEN,size=17)
aws.db('PostgreSQL\nExisting application database',895,845,w=125,h=58)
aws.db('Redis\nExisting session store',1205,845,w=125,h=58)

# CI/CD -> AWS deploy edges (clean non-overlapping corridors)
aws.edge([(1337,310),(1337,368),(828,368),(828,455)],'CD-1 · S3 sync + CloudFront invalidation',color=BLUE,dash=True)
aws.edge([(1012,281),(1012,615),(1240,615),(1240,708)],'CD-2 · SSH/SCP JAR + systemd restart',color=ORANGE,dash=True)

# Runtime edges
aws.edge([(155,688),(392,688)],'1 · HTTPS')
aws.edge([(430,582),(430,650)],'TLS',dash=True)
aws.edge([(468,668),(625,668),(625,493),(790,493)],'2a · Web assets')
aws.edge([(468,706),(575,706),(575,868),(842,868),(842,742),(860,742)],'2b · /api/* & /socket.io/*')
aws.edge([(1060,742),(1130,742)],'3')
aws.edge([(1235,776),(1235,812),(957,812),(957,845)],'4 · SQL')
aws.edge([(1267,776),(1267,845)])
aws.edge([(1340,546),(1340,708)],'Provider API / callback',dash=True)
aws.note('Runtime: CloudFront + S3 (Web) and EC2 + nginx (API/Socket.IO, systemd arenapulse-backend). PostgreSQL and Redis are existing application stores (not RDS/ElastiCache).\nCI/CD: Jenkins LTS (Docker) polls GitHub main, builds Spring Boot JAR + Vite dist, and requires Manual Release Gate approval before S3/CloudFront or EC2 deployment.',40,1040,1440,76)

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
