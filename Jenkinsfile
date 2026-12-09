pipeline {
    agent any

    tools {
        maven 'Maven-3.9'
        nodejs 'Node-22'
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
    }

    post {
        success {
            echo 'Build ArenaPulse thanh cong!'
        }
        failure {
            echo 'Build that bai — kiem tra Console Output.'
        }
    }
}
//Comment test log jenkins


