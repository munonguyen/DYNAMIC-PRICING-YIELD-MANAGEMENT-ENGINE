pipeline {
    agent any

    tools {
        maven 'Maven-3.9'
        nodejs 'Node-22'
    }

    environment {
        AWS_DEFAULT_REGION = 'ap-southeast-1'
        S3_BUCKET          = 'arenapulse-online-fe-592229131176'
        CLOUDFRONT_ID      = 'E1CBOJA74ST4DL'
        EC2_SERVICE        = 'arenapulse-backend'
        EC2_APP_DIR        = '/opt/arenapulse'
    }

    stages {
        stage('Checkout') {
            steps {
                checkout scm
            }
        }

        stage('Build Backend (Spring Boot)') {
            steps {
                sh 'mvn -B clean package -DskipTests'
            }
        }

        stage('Build Frontend (React + Vite)') {
            steps {
                dir('frontend') {
                    sh 'npm ci && npm run build'
                }
            }
        }

        stage('Archive Artifacts') {
            steps {
                archiveArtifacts artifacts: 'target/*.jar', fingerprint: true
            }
        }

        stage('Approve Deploy') {
            steps {
                script {
                    try {
                        timeout(time: 10, unit: 'MINUTES') {
                            env.DEPLOY_TARGET = input(
                                message: 'Chon che do deploy (mac dinh SKIP, nen chay DRY_RUN_CHECK truoc):',
                                ok: 'Tiep tuc',
                                parameters: [
                                    choice(
                                        name: 'TARGET',
                                        choices: ['SKIP', 'DRY_RUN_CHECK', 'FRONTEND_S3', 'BACKEND_EC2'],
                                        description: 'SKIP = chi build CI | DRY_RUN_CHECK = test SSH EC2 + S3 khong ghi de | FRONTEND_S3 = deploy Web | BACKEND_EC2 = deploy JAR'
                                    )
                                ]
                            )
                        }
                    } catch (err) {
                        echo 'Het 10 phut khong duyet (hoac da huy) -> tu dong bo qua deploy.'
                        env.DEPLOY_TARGET = 'SKIP'
                    }
                }
            }
        }

        stage('Dry-Run Check (EC2 + S3)') {
            when { expression { env.DEPLOY_TARGET == 'DRY_RUN_CHECK' } }
            steps {
                withCredentials([
                    sshUserPrivateKey(credentialsId: 'ec2-arenapulse-ssh', keyFileVariable: 'EC2_KEY', usernameVariable: 'EC2_USER'),
                    string(credentialsId: 'ec2-arenapulse-host', variable: 'EC2_HOST'),
                    string(credentialsId: 'aws-access-key-id', variable: 'AWS_ACCESS_KEY_ID'),
                    string(credentialsId: 'aws-secret-access-key', variable: 'AWS_SECRET_ACCESS_KEY')
                ]) {
                    sh '''
                        set -e
                        echo "=== 1. Check AWS CLI & S3 access ==="
                        aws --version
                        aws s3 ls "s3://${S3_BUCKET}/index.html"

                        echo "=== 2. Check EC2 SSH & systemd service ==="
                        ssh -i "$EC2_KEY" -o StrictHostKeyChecking=accept-new -o ConnectTimeout=10 "$EC2_USER@$EC2_HOST" "
                          hostname
                          systemctl is-active ${EC2_SERVICE}
                          systemctl cat ${EC2_SERVICE} | grep -E 'ExecStart|WorkingDirectory' || true
                          ls -la ${EC2_APP_DIR}
                        "
                    '''
                }
            }
        }

        stage('Deploy Frontend (S3 + CloudFront)') {
            when { expression { env.DEPLOY_TARGET == 'FRONTEND_S3' } }
            steps {
                withCredentials([
                    string(credentialsId: 'aws-access-key-id', variable: 'AWS_ACCESS_KEY_ID'),
                    string(credentialsId: 'aws-secret-access-key', variable: 'AWS_SECRET_ACCESS_KEY')
                ]) {
                    sh '''
                        set -e
                        # 1. Upload hashed assets (immutable, KHONG dung --delete)
                        aws s3 sync frontend/dist/assets "s3://${S3_BUCKET}/assets" \
                          --cache-control "public, max-age=31536000, immutable"

                        # 2. Upload static HTML pages neu co
                        for f in privacy.html terms.html; do
                          if [ -f "frontend/dist/${f}" ]; then
                            aws s3 cp "frontend/dist/${f}" "s3://${S3_BUCKET}/${f}" \
                              --cache-control "no-cache,no-store,must-revalidate" \
                              --content-type "text/html; charset=utf-8"
                          fi
                        done

                        # 3. Cap nhat index.html (no-cache)
                        aws s3 cp frontend/dist/index.html "s3://${S3_BUCKET}/index.html" \
                          --cache-control "no-cache,no-store,must-revalidate" \
                          --content-type "text/html; charset=utf-8"

                        # 4. Invalidate CloudFront
                        aws cloudfront create-invalidation \
                          --distribution-id "${CLOUDFRONT_ID}" \
                          --paths "/" "/index.html"
                    '''
                }
            }
        }

        stage('Deploy Backend (EC2)') {
            when { expression { env.DEPLOY_TARGET == 'BACKEND_EC2' } }
            steps {
                withCredentials([
                    sshUserPrivateKey(credentialsId: 'ec2-arenapulse-ssh', keyFileVariable: 'EC2_KEY', usernameVariable: 'EC2_USER'),
                    string(credentialsId: 'ec2-arenapulse-host', variable: 'EC2_HOST')
                ]) {
                    sh '''
                        set -e
                        JAR_FILE=$(ls target/*.jar | grep -v original | head -n 1)
                        TS=$(date +%Y%m%d-%H%M%S)
                        echo "Uploading ${JAR_FILE}..."

                        scp -i "$EC2_KEY" -o StrictHostKeyChecking=accept-new \
                          "$JAR_FILE" "$EC2_USER@$EC2_HOST:/tmp/arenapulse-${TS}.jar"

                        ssh -i "$EC2_KEY" -o StrictHostKeyChecking=accept-new "$EC2_USER@$EC2_HOST" \
                          "EC2_SERVICE='${EC2_SERVICE}' EC2_APP_DIR='${EC2_APP_DIR}' TS='${TS}' bash -s" <<'EOF'
set -e
TARGET_JAR=$(systemctl cat "$EC2_SERVICE" | grep -oE '/[^ ]+[.]jar' | head -n 1)
if [ -z "$TARGET_JAR" ]; then
  echo "ERROR: Khong tim thay duong dan .jar trong systemd unit $EC2_SERVICE"
  exit 1
fi
echo "Target JAR: $TARGET_JAR"
sudo mkdir -p "$EC2_APP_DIR/backups"
if [ -f "$TARGET_JAR" ]; then
  sudo cp "$TARGET_JAR" "$EC2_APP_DIR/backups/backup-${TS}.jar"
fi
sudo mv "/tmp/arenapulse-${TS}.jar" "$TARGET_JAR"
sudo systemctl restart "$EC2_SERVICE"
sleep 5
systemctl is-active "$EC2_SERVICE"
EOF
                    '''
                }
            }
        }
    }

    post {
        success {
            echo "Pipeline hoan tat (DEPLOY_TARGET=${env.DEPLOY_TARGET ?: 'NONE'})."
        }
        failure {
            echo 'Pipeline that bai — kiem tra Console Output.'
        }
    }
}
