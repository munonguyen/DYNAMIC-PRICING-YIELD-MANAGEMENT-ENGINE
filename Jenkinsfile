pipeline {
    agent any

    options {
        skipDefaultCheckout(true)
        disableConcurrentBuilds()
    }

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
        // The advisor runs on the Ubuntu host, the saved SSH credential defaults to Amazon Linux.
        ADVISOR_EC2_USER   = 'ubuntu'
    }

    stages {
        stage('Checkout') {
            steps {
                script {
                    def revision = checkout scm
                    env.VENUE_NEWS_RELEASE = 'false'
                    env.ADVISOR_CHANGED = 'false'
                    env.ADVISOR_ONLY = 'false'
                    if (revision.GIT_BRANCH in ['origin/main', 'main']) {
                        // The reviewed V69/V71 news overlay is scoped to one commit and its retries.
                        env.VENUE_NEWS_RELEASE = (sh(returnStatus: true, script: '''
                            test "$(git rev-parse HEAD^)" = ef2b2f1096145b405fb8c150f8e9cb7d331e48a3 &&
                            test "$(git rev-parse HEAD:src)" = 17fbefa021236b56230b3d1bd55853e60fd1f546 &&
                            test "$(git rev-parse HEAD:frontend)" = e72f11b92a0644406195f569c9c92045d70c2b6c &&
                            test "$(git rev-parse HEAD:deploy/venue-news)" = 954b1cd8fa1e119de5f9b00b304359b875836a46
                        ''') == 0).toString()
                        withEnv(["BASE_REV=${revision.GIT_PREVIOUS_SUCCESSFUL_COMMIT ?: ''}"]) {
                            def scope = sh(script: 'bash deploy/advisor-ai/scope.sh', returnStdout: true).trim()
                            env.ADVISOR_CHANGED = (scope != 'other').toString()
                            env.ADVISOR_ONLY = (scope == 'advisor').toString()
                            if (env.VENUE_NEWS_RELEASE == 'true') {
                                env.ADVISOR_CHANGED = 'false'
                                env.ADVISOR_ONLY = 'false'
                            }
                            echo "Release scope: ${scope}"
                        }
                    }
                }
            }
        }

        stage('Verify Spring AI advisor') {
            steps {
                sh 'mvn -B -ntp -f advisor-ai/pom.xml clean verify'
                archiveArtifacts artifacts: 'advisor-ai/target/arena-advisor-ai-*.jar', fingerprint: true
            }
            post {
                always { junit testResults: 'advisor-ai/target/surefire-reports/TEST-*.xml', allowEmptyResults: true }
            }
        }

        stage('Build Backend (Spring Boot)') {
            when { expression { env.ADVISOR_ONLY != 'true' } }
            steps {
                sh 'mvn -B clean package -DskipTests'
            }
        }

        stage('Build Frontend (React + Vite)') {
            when { expression { env.ADVISOR_ONLY != 'true' } }
            steps {
                dir('frontend') {
                    sh 'npm ci && npm run build'
                }
            }
        }

        stage('Archive Artifacts') {
            when { expression { env.ADVISOR_ONLY != 'true' } }
            steps {
                archiveArtifacts artifacts: 'target/*.jar', fingerprint: true
            }
        }

        stage('Deploy advisor JAR (EC2, no activation)') {
            when { expression { env.ADVISOR_CHANGED == 'true' } }
            steps {
                withCredentials([
                    sshUserPrivateKey(credentialsId: 'ec2-arenapulse-ssh', keyFileVariable: 'EC2_KEY'),
                    string(credentialsId: 'ec2-arenapulse-host', variable: 'EC2_HOST')
                ]) {
                    sh 'bash deploy/advisor-ai/publish.sh'
                }
            }
        }

        stage('Deploy venue news management V69 and V71') {
            when { expression { env.VENUE_NEWS_RELEASE == 'true' } }
            steps {
                withCredentials([
                    sshUserPrivateKey(credentialsId: 'ec2-arenapulse-ssh', keyFileVariable: 'EC2_KEY'),
                    string(credentialsId: 'ec2-arenapulse-host', variable: 'EC2_HOST')
                ]) {
                    sh 'bash deploy/venue-news/publish.sh'
                }
            }
        }

        stage('Deploy Frontend (S3 + CloudFront)') {
            when { expression { env.ADVISOR_ONLY != 'true' } }
            steps {
                withCredentials([
                    string(credentialsId: 'aws-access-key-id', variable: 'AWS_ACCESS_KEY_ID'),
                    string(credentialsId: 'aws-secret-access-key', variable: 'AWS_SECRET_ACCESS_KEY')
                ]) {
                    sh '''
                        set -e
                        # 1. Upload hashed assets (immutable, KHONG dung --delete de tranh 404 chunk dang chay)
                        aws s3 sync frontend/dist/assets "s3://${S3_BUCKET}/assets" \
                          --cache-control "public, max-age=31536000, immutable"

                        # 2. Sync static media/brand/auth dirs (dung --size-only de tranh tai lai file khong doi)
                        if [ -d "frontend/dist/images" ]; then
                          aws s3 sync frontend/dist/images "s3://${S3_BUCKET}/images" \
                            --size-only \
                            --cache-control "public, max-age=86400"
                        fi
                        if [ -d "frontend/dist/brand" ]; then
                          aws s3 sync frontend/dist/brand "s3://${S3_BUCKET}/brand" \
                            --size-only \
                            --cache-control "public, max-age=86400"
                        fi
                        if [ -d "frontend/dist/auth" ]; then
                          aws s3 sync frontend/dist/auth "s3://${S3_BUCKET}/auth" \
                            --size-only \
                            --cache-control "no-cache,no-store,must-revalidate"
                        fi
                        if [ -d "frontend/dist/videos" ]; then
                          aws s3 sync frontend/dist/videos "s3://${S3_BUCKET}/videos" \
                            --size-only \
                            --cache-control "public, max-age=604800"
                        fi

                        # 3. Upload static HTML & root icon files neu co
                        for f in privacy.html terms.html; do
                          if [ -f "frontend/dist/${f}" ]; then
                            aws s3 cp "frontend/dist/${f}" "s3://${S3_BUCKET}/${f}" \
                              --cache-control "no-cache,no-store,must-revalidate" \
                              --content-type "text/html; charset=utf-8"
                          fi
                        done
                        for f in favicon.svg apple-touch-icon.png; do
                          if [ -f "frontend/dist/${f}" ]; then
                            aws s3 cp "frontend/dist/${f}" "s3://${S3_BUCKET}/${f}" \
                              --cache-control "public, max-age=86400"
                          fi
                        done

                        # 4. Cap nhat index.html (no-cache)
                        aws s3 cp frontend/dist/index.html "s3://${S3_BUCKET}/index.html" \
                          --cache-control "no-cache,no-store,must-revalidate" \
                          --content-type "text/html; charset=utf-8"

                        # 5. Invalidate CloudFront
                        aws cloudfront create-invalidation \
                          --distribution-id "${CLOUDFRONT_ID}" \
                          --paths "/" "/index.html" "/images/rankings/*" "/images/news/*"
                    '''
                }
            }
        }

        stage('Approve Backend Deploy') {
            when { expression { env.ADVISOR_ONLY != 'true' && env.VENUE_NEWS_RELEASE != 'true' } }
            steps {
                script {
                    try {
                        timeout(time: 5, unit: 'MINUTES') {
                            env.DEPLOY_TARGET = input(
                                message: 'Frontend da duoc tu dong deploy S3+CloudFront. Chon thao tac tiep theo cho Backend EC2 (mac dinh SKIP):',
                                ok: 'Tiep tuc',
                                parameters: [
                                    choice(
                                        name: 'TARGET',
                                        choices: ['SKIP', 'DRY_RUN_CHECK', 'BACKEND_EC2'],
                                        description: 'SKIP = ket thuc sau deploy Web | DRY_RUN_CHECK = test SSH EC2 + S3 | BACKEND_EC2 = deploy JAR len EC2'
                                    )
                                ]
                            )
                        }
                    } catch (err) {
                        echo 'Het 5 phut khong duyet Backend (hoac da huy) -> giu nguyen Backend EC2.'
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

        stage('Deploy Backend (EC2)') {
            when { expression { env.DEPLOY_TARGET == 'BACKEND_EC2' && env.VENUE_NEWS_RELEASE != 'true' } }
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
